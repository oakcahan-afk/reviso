import { useId } from 'react';
import { useSearchParams } from 'react-router';
import { CardEditor } from '../components/editor/CardEditor';
import { AiJsonImportTab } from '../components/importExport/AiJsonImportTab';
import { CsvImportTab } from '../components/importExport/CsvImportTab';
import { ExportDeckTab } from '../components/importExport/ExportDeckTab';
import { LibraryTab } from '../components/importExport/LibraryTab';
import { useNodeIndex } from '../hooks/useNodeIndex';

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

function parseCreateShareTab(raw: string | null): CreateShareTabId {
  if (
    raw === 'quick' ||
    raw === 'ai' ||
    raw === 'csv' ||
    raw === 'export' ||
    raw === 'library'
  ) {
    return raw;
  }
  return 'quick';
}

export function CreateSharePage() {
  const tabsPrefix = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const index = useNodeIndex();

  const activeTab = parseCreateShareTab(searchParams.get('tab'));

  const handleSelectTab = (tabId: CreateShareTabId) => {
    const next = new URLSearchParams(searchParams);
    if (tabId === 'quick') {
      next.delete('tab');
    } else {
      next.set('tab', tabId);
    }
    setSearchParams(next, { replace: true });
  };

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
        {activeTab === 'quick' && (
          <CardEditor mode="create" showSaveAndContinue />
        )}
        {activeTab === 'ai' &&
          (index ? (
            <AiJsonImportTab index={index} />
          ) : (
            <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
              Chargement…
            </p>
          ))}
        {activeTab === 'csv' &&
          (index ? (
            <CsvImportTab index={index} />
          ) : (
            <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
              Chargement…
            </p>
          ))}
        {activeTab === 'export' &&
          (index ? (
            <ExportDeckTab index={index} />
          ) : (
            <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
              Chargement…
            </p>
          ))}
        {activeTab === 'library' && <LibraryTab />}
      </div>
    </section>
  );
}
