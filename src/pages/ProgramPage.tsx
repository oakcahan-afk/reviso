import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Breadcrumb } from '../components/program/Breadcrumb';
import { MasteryTableView } from '../components/program/MasteryTableView';
import { NameDialog } from '../components/program/NameDialog';
import { NodeScreen } from '../components/program/NodeScreen';
import { ProgramTree } from '../components/program/ProgramTree';
import { createNode } from '../db/hierarchy';
import { getAncestors } from '../engine/hierarchy';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useNodeIndex } from '../hooks/useNodeIndex';

const SHOW_ARCHIVED_KEY = 'reviso-show-archived';

function readInitialShowArchived(): boolean {
  try {
    return localStorage.getItem(SHOW_ARCHIVED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function ProgramPage() {
  const params = useParams<{ nodeId?: string }>();
  const nodeId = params.nodeId ?? null;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const index = useNodeIndex();
  const [showArchived, setShowArchived] = useState(readInitialShowArchived);
  const [createYearOpen, setCreateYearOpen] = useState(false);
  const [prevNodeId, setPrevNodeId] = useState(nodeId);

  const view = searchParams.get('view') === 'table' ? 'table' : 'tree';

  if (nodeId !== prevNodeId) {
    setPrevNodeId(nodeId);
    if (createYearOpen) {
      setCreateYearOpen(false);
    }
  }

  const handleToggleArchived = (checked: boolean) => {
    setShowArchived(checked);
    try {
      localStorage.setItem(SHOW_ARCHIVED_KEY, String(checked));
    } catch {
      // Ignore storage errors in restricted environments.
    }
  };

  const handleSelectView = (nextView: 'tree' | 'table') => {
    setCreateYearOpen(false);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextView === 'table') {
        next.set('view', 'table');
      } else {
        next.delete('view');
      }
      return next;
    });
  };

  const handleNavigate = (id: string | null) => {
    setCreateYearOpen(false);
    void navigate(id ? `/programme/${id}` : '/programme');
  };

  const handleCreateYear = async (name: string) => {
    await createNode(null, name);
  };

  if (!index) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  const currentNode = nodeId !== null ? index.byId.get(nodeId) : undefined;
  const ancestors =
    nodeId !== null && currentNode ? getAncestors(index, nodeId) : [];

  const viewToggle = (
    <div
      role="group"
      aria-label="Mode d'affichage du programme"
      className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100/80 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <button
        type="button"
        aria-pressed={view === 'tree'}
        onClick={() => handleSelectView('tree')}
        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
          view === 'tree'
            ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-neutral-50'
            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
        }`}
      >
        Arborescence
      </button>
      <button
        type="button"
        aria-pressed={view === 'table'}
        onClick={() => handleSelectView('table')}
        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
          view === 'table'
            ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-neutral-50'
            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
        }`}
      >
        Tableau de suivi
      </button>
    </div>
  );

  const archivedToggle = (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400">
      <input
        type="checkbox"
        checked={showArchived}
        onChange={(event) => handleToggleArchived(event.target.checked)}
        className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
      />
      <span>Afficher archivés</span>
    </label>
  );

  if (isDesktop) {
    return (
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleNavigate(null)}
              className="rounded text-lg font-semibold tracking-tight text-neutral-900 transition-colors hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-100 dark:hover:text-neutral-300"
            >
              Programme
            </button>
            {viewToggle}
          </div>
          <div className="flex items-center gap-4">
            {archivedToggle}
            {nodeId !== null && view === 'tree' && (
              <button
                type="button"
                aria-label="+ Année"
                onClick={() => setCreateYearOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Année</span>
              </button>
            )}
          </div>
        </div>

        {view === 'table' ? (
          <MasteryTableView
            index={index}
            showArchived={showArchived}
            onNavigateToNode={handleNavigate}
          />
        ) : (
          <div className="grid grid-cols-[320px_minmax(0,1fr)] items-start gap-6">
            <aside className="sticky top-6 max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-xl border border-neutral-200/80 bg-neutral-50/40 p-2 dark:border-neutral-800 dark:bg-neutral-900/30">
              <ProgramTree
                index={index}
                selectedId={nodeId}
                showArchived={showArchived}
                onSelect={handleNavigate}
              />
            </aside>

            <div className="min-w-0 space-y-4">
              {currentNode && (
                <Breadcrumb
                  ancestors={ancestors}
                  current={currentNode}
                  onNavigate={handleNavigate}
                />
              )}
              <NodeScreen
                key={nodeId ?? 'root'}
                nodeId={nodeId}
                index={index}
                showArchived={showArchived}
                onNavigate={handleNavigate}
              />
            </div>
          </div>
        )}

        <NameDialog
          open={createYearOpen && nodeId !== null && view === 'tree'}
          title="Nouvelle année"
          label="Nom"
          placeholder="Ex. Année"
          submitLabel="Créer"
          onSubmit={handleCreateYear}
          onClose={() => setCreateYearOpen(false)}
        />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {view === 'tree' && currentNode && (
            <Breadcrumb
              ancestors={ancestors}
              current={currentNode}
              onNavigate={handleNavigate}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {viewToggle}
          {archivedToggle}
        </div>
      </div>

      {view === 'table' ? (
        <MasteryTableView
          index={index}
          showArchived={showArchived}
          onNavigateToNode={handleNavigate}
        />
      ) : (
        <NodeScreen
          key={nodeId ?? 'root'}
          nodeId={nodeId}
          index={index}
          showArchived={showArchived}
          onNavigate={handleNavigate}
        />
      )}
    </section>
  );
}
