import { useId } from 'react';
import { BookOpen, HelpCircle, X } from 'lucide-react';

export type SessionSidePanelKind = 'sheet' | 'question' | null;

export interface SessionSidePanelsProps {
  activePanel: SessionSidePanelKind;
  chapterName: string | null;
  contextLabel: string | null;
  onClose: () => void;
}

export function SessionSidePanels({
  activePanel,
  chapterName,
  contextLabel,
  onClose,
}: SessionSidePanelsProps) {
  const titleId = useId();

  if (activePanel === null) {
    return null;
  }

  const isSheet = activePanel === 'sheet';
  const title = isSheet
    ? `Fiche de synthèse — ${chapterName ?? 'Chapitre'}`
    : 'Carnet de questions';

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-neutral-950/35 backdrop-blur-[1px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full w-full max-w-md flex-col border-l border-neutral-200 bg-white text-neutral-900 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
      >
        <header className="flex items-start justify-between gap-3 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              {isSheet ? (
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <h2
              id={titleId}
              className="truncate text-sm font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau"
            className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <kbd className="hidden rounded border border-neutral-200 px-1.5 py-0.5 font-sans text-[10px] font-medium text-neutral-500 sm:inline-block dark:border-neutral-700 dark:text-neutral-400">
              Échap
            </kbd>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-6">
          {contextLabel && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-300">
              {contextLabel}
            </div>
          )}

          {isSheet ? (
            <div className="space-y-2 rounded-xl border border-dashed border-neutral-200 p-4 text-sm leading-relaxed text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                Fiche de synthèse disponible en Phase 4
              </p>
              <p>
                Vous pourrez bientôt consulter et annoter la fiche du chapitre{' '}
                <span className="font-medium text-neutral-800 dark:text-neutral-200">
                  {chapterName ?? 'en cours'}
                </span>{' '}
                directement pendant vos révisions, sans quitter votre session.
              </p>
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-dashed border-neutral-200 p-4 text-sm leading-relaxed text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                Carnet de questions disponible en Phase 4
              </p>
              <p>
                Vous pourrez bientôt noter une question à poser à votre enseignant
                ou à éclaircir plus tard, automatiquement reliée à cette carte et
                à son chapitre.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
