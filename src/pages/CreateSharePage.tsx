import { useId, useState } from 'react';
import { CardEditor } from '../components/editor/CardEditor';

type CreateShareTabId = 'quick' | 'ai' | 'csv' | 'export' | 'library';

interface TabDefinition {
  id: CreateShareTabId;
  label: string;
}

const TABS: TabDefinition[] = [
  { id: 'quick', label: 'Éditeur rapide' },
  { id: 'ai', label: 'Import IA' },
  { id: 'csv', label: 'Import CSV' },
  { id: 'export', label: 'Exporter' },
  { id: 'library', label: 'Bibliothèque' },
];

export function CreateSharePage() {
  const tabsPrefix = useId();
  const [activeTab, setActiveTab] = useState<CreateShareTabId>('quick');

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        Créer &amp; Partager
      </h1>

      <div
        role="tablist"
        aria-label="Sections de création et partage"
        className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${tabsPrefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${tabsPrefix}-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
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

      {activeTab === 'quick' ? (
        <div
          id={`${tabsPrefix}-panel-quick`}
          role="tabpanel"
          aria-labelledby={`${tabsPrefix}-tab-quick`}
        >
          <CardEditor mode="create" showSaveAndContinue />
        </div>
      ) : (
        <div
          id={`${tabsPrefix}-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`${tabsPrefix}-tab-${activeTab}`}
          className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center dark:border-neutral-700 dark:bg-neutral-900/50"
        >
          <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
            {TABS.find((t) => t.id === activeTab)?.label}
          </p>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Disponible en Phase 5
          </p>
        </div>
      )}
    </section>
  );
}
