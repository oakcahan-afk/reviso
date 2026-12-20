import { ChevronRight } from 'lucide-react';
import type { HierarchyNode } from '../../types';

export interface BreadcrumbProps {
  ancestors: HierarchyNode[];
  current?: HierarchyNode;
  onNavigate: (id: string | null) => void;
}

export function Breadcrumb({
  ancestors,
  current,
  onNavigate,
}: BreadcrumbProps) {
  return (
    <nav
      aria-label="Fil d'Ariane"
      className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400"
    >
      <button
        type="button"
        onClick={() => onNavigate(null)}
        className="rounded px-1.5 py-0.5 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        Programme
      </button>

      {ancestors.map((ancestor) => (
        <span key={ancestor.id} className="inline-flex min-w-0 items-center gap-1">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onNavigate(ancestor.id)}
            className="max-w-[12rem] truncate rounded px-1.5 py-0.5 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            {ancestor.name}
          </button>
        </span>
      ))}

      {current && (
        <span className="inline-flex min-w-0 items-center gap-1">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
          <span
            aria-current="page"
            className="max-w-[16rem] truncate px-1.5 py-0.5 font-medium text-neutral-900 dark:text-neutral-100"
          >
            {current.name}
          </span>
        </span>
      )}
    </nav>
  );
}
