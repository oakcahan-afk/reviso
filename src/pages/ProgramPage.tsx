import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Breadcrumb } from '../components/program/Breadcrumb';
import { NodeScreen } from '../components/program/NodeScreen';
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
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const index = useNodeIndex();
  const [showArchived, setShowArchived] = useState(readInitialShowArchived);

  const handleToggleArchived = (checked: boolean) => {
    setShowArchived(checked);
    try {
      localStorage.setItem(SHOW_ARCHIVED_KEY, String(checked));
    } catch {
      // Ignore storage errors in restricted environments.
    }
  };

  const handleNavigate = (id: string | null) => {
    void navigate(id ? `/programme/${id}` : '/programme');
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

  return (
    <section
      className={isDesktop ? 'space-y-5' : 'space-y-4'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {currentNode && (
            <Breadcrumb
              ancestors={ancestors}
              current={currentNode}
              onNavigate={handleNavigate}
            />
          )}
        </div>
        <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => handleToggleArchived(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
          <span>Afficher archivés</span>
        </label>
      </div>

      <NodeScreen
        nodeId={nodeId}
        index={index}
        showArchived={showArchived}
        onNavigate={handleNavigate}
      />
    </section>
  );
}
