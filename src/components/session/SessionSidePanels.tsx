import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  Check,
  HelpCircle,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  QuestionError,
  createQuestion,
  updateQuestion,
} from '../../db/questions';
import { findSheetForNode } from '../../db/studySheets';
import type { Question } from '../../types';
import { StudySheetEditor } from '../sheets/StudySheetEditor';

export type SessionSidePanelKind = 'sheet' | 'question' | null;

export interface SessionSidePanelsProps {
  activePanel: SessionSidePanelKind;
  subjectId: string | null;
  chapterId: string | null;
  chapterName: string | null;
  subchapterId: string | null;
  subchapterName: string | null;
  cardId: string | null;
  contextLabel: string | null;
  onClose: () => void;
}

const FIRST_FIELD_SELECTOR =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isElementVisibleInContainer(
  el: HTMLElement,
  container: HTMLElement,
): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== container) {
    if (
      cur.hidden ||
      cur.hasAttribute('hidden') ||
      cur.hasAttribute('inert') ||
      cur.getAttribute('aria-hidden') === 'true'
    ) {
      return false;
    }
    const style = window.getComputedStyle(cur);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    cur = cur.parentElement;
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (el) => isElementVisibleInContainer(el, container),
  );
}

interface SheetPanelContentProps {
  chapterId: string | null;
  chapterName: string | null;
  subchapterId: string | null;
  subchapterName: string | null;
  onSubmittingChange: (submitting: boolean) => void;
}

function SheetPanelContent({
  chapterId,
  chapterName,
  subchapterId,
  subchapterName,
  onSubmittingChange,
}: SheetPanelContentProps) {
  const scopeContextKey = `${chapterId ?? ''}:${subchapterId ?? ''}`;
  const [prevScopeContextKey, setPrevScopeContextKey] =
    useState(scopeContextKey);
  const [scopeOverride, setScopeOverride] = useState<
    'chapter' | 'subchapter' | null
  >(null);

  if (scopeContextKey !== prevScopeContextKey) {
    setPrevScopeContextKey(scopeContextKey);
    setScopeOverride(null);
  }

  const sheets = useLiveQuery(async () => {
    if (!chapterId) return [];
    return db.studySheets.where('chapterId').equals(chapterId).toArray();
  }, [chapterId]);

  const chapterSheet =
    chapterId && sheets ? findSheetForNode(sheets, chapterId, null) : undefined;
  const subchapterSheet =
    chapterId && subchapterId && sheets
      ? findSheetForNode(sheets, chapterId, subchapterId)
      : undefined;
  const effectiveScope: 'chapter' | 'subchapter' = subchapterId
    ? (scopeOverride ?? (subchapterSheet ? 'subchapter' : 'chapter'))
    : 'chapter';
  const targetSubId = effectiveScope === 'subchapter' ? subchapterId : null;
  const targetName =
    effectiveScope === 'subchapter'
      ? (subchapterName ?? 'Sous-chapitre')
      : (chapterName ?? 'Chapitre');
  const targetSheet =
    effectiveScope === 'subchapter' ? subchapterSheet : chapterSheet;

  return (
    <div className="space-y-4">
      {subchapterId && (
        <div
          role="group"
          aria-label="Portée de la fiche de synthèse"
          className="flex items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-950"
        >
          <button
            type="button"
            aria-pressed={effectiveScope === 'chapter'}
            onClick={() => setScopeOverride('chapter')}
            className={`min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
              effectiveScope === 'chapter'
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            Chapitre : {chapterName ?? 'Chapitre'}
          </button>
          <button
            type="button"
            aria-pressed={effectiveScope === 'subchapter'}
            onClick={() => setScopeOverride('subchapter')}
            className={`min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
              effectiveScope === 'subchapter'
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            Sous-chapitre : {subchapterName ?? 'Sous-chapitre'}
          </button>
        </div>
      )}

      {!chapterId ? (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Aucun chapitre associé à cette carte.
        </p>
      ) : sheets === undefined ? (
        <p className="py-4 text-sm text-neutral-500 dark:text-neutral-400">
          Chargement…
        </p>
      ) : (
        <StudySheetEditor
          compact
          key={`${chapterId}:${targetSubId ?? ''}`}
          chapterId={chapterId}
          subchapterId={targetSubId}
          defaultTitle={targetName}
          sheet={targetSheet ?? null}
          onSubmittingChange={onSubmittingChange}
        />
      )}
    </div>
  );
}

interface QuestionPanelContentProps {
  subjectId: string | null;
  chapterId: string | null;
  cardId: string | null;
}

function QuestionPanelContent({
  subjectId,
  chapterId,
  cardId,
}: QuestionPanelContentProps) {
  const questionFieldId = useId();
  const questionContextKey = cardId ?? '';
  const [prevQuestionContextKey, setPrevQuestionContextKey] =
    useState(questionContextKey);
  const [questionText, setQuestionText] = useState('');
  const [questionSubmitting, setQuestionSubmitting] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [togglingQuestionId, setTogglingQuestionId] = useState<string | null>(
    null,
  );

  if (questionContextKey !== prevQuestionContextKey) {
    setPrevQuestionContextKey(questionContextKey);
    setQuestionText('');
    setQuestionError(null);
    setQuestionSubmitting(false);
    setTogglingQuestionId(null);
  }

  const questions = useLiveQuery(async () => {
    if (!subjectId && !chapterId && !cardId) return [];
    const list = subjectId
      ? await db.questions.where('subjectId').equals(subjectId).toArray()
      : await db.questions.toArray();
    return list
      .filter(
        (q) =>
          (cardId !== null && q.cardId === cardId) ||
          (chapterId !== null && q.chapterId === chapterId),
      )
      .sort((a, b) => {
        if (a.resolved !== b.resolved) {
          return a.resolved ? 1 : -1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [subjectId, chapterId, cardId]);

  const handleCreateQuestion = async (event: FormEvent) => {
    event.preventDefault();
    if (questionSubmitting) return;
    if (!subjectId) {
      setQuestionError('Matière introuvable pour cette carte.');
      return;
    }

    setQuestionSubmitting(true);
    setQuestionError(null);
    try {
      await createQuestion({
        subjectId,
        chapterId: chapterId ?? undefined,
        cardId: cardId ?? undefined,
        text: questionText,
      });
      setQuestionText('');
    } catch (err) {
      setQuestionError(
        err instanceof QuestionError
          ? err.message
          : "Impossible d'ajouter la question.",
      );
    } finally {
      setQuestionSubmitting(false);
    }
  };

  const handleToggleResolved = async (question: Question) => {
    if (togglingQuestionId === question.id) return;
    setTogglingQuestionId(question.id);
    setQuestionError(null);
    try {
      await updateQuestion(question.id, { resolved: !question.resolved });
    } catch (err) {
      setQuestionError(
        err instanceof QuestionError
          ? err.message
          : 'Impossible de mettre à jour la question.',
      );
    } finally {
      setTogglingQuestionId(null);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          void handleCreateQuestion(e);
        }}
        noValidate
        className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/50"
      >
        <div className="space-y-1.5">
          <label
            htmlFor={questionFieldId}
            className="block text-xs font-medium text-neutral-700 dark:text-neutral-200"
          >
            Nouvelle question
          </label>
          <textarea
            id={questionFieldId}
            rows={3}
            value={questionText}
            onChange={(event) => {
              setQuestionText(event.target.value);
              if (questionError) setQuestionError(null);
            }}
            placeholder="Notez une question à poser à votre enseignant ou à éclaircir plus tard…"
            className="w-full resize-y rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
          />
        </div>

        {questionError && (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {questionError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={questionSubmitting || !subjectId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {questionSubmitting ? 'Ajout…' : 'Ajouter au carnet'}
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Questions liées
        </h3>

        {questions === undefined ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Chargement…
          </p>
        ) : questions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-200 px-3.5 py-4 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            Aucune question enregistrée pour ce chapitre ou cette carte.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {questions.map((question) => {
              const isCurrentCard =
                cardId !== null && question.cardId === cardId;
              const isBusy = togglingQuestionId === question.id;

              return (
                <li
                  key={question.id}
                  className={`space-y-2 rounded-xl border p-3.5 ${
                    question.resolved
                      ? 'border-neutral-200/80 bg-neutral-50/70 opacity-75 dark:border-neutral-800/80 dark:bg-neutral-950/40'
                      : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isCurrentCard && (
                      <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                        Cette carte
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        question.resolved
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      }`}
                    >
                      {question.resolved ? 'Résolue' : 'En attente'}
                    </span>
                  </div>

                  <p
                    className={`text-sm leading-relaxed whitespace-pre-wrap ${
                      question.resolved
                        ? 'text-neutral-600 line-through dark:text-neutral-400'
                        : 'text-neutral-900 dark:text-neutral-100'
                    }`}
                  >
                    {question.text}
                  </p>

                  {question.answer && (
                    <p className="rounded-lg bg-neutral-100/80 px-2.5 py-1.5 text-xs leading-relaxed text-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300">
                      {question.answer}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void handleToggleResolved(question);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      {question.resolved ? (
                        <>
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Rouvrir
                        </>
                      ) : (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Marquer résolue
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export function SessionSidePanels({
  activePanel,
  subjectId,
  chapterId,
  chapterName,
  subchapterId,
  subchapterName,
  cardId,
  contextLabel,
  onClose,
}: SessionSidePanelsProps) {
  const titleId = useId();
  const asideRef = useRef<HTMLElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const [prevPanel, setPrevPanel] = useState(activePanel);
  const [sheetSubmitting, setSheetSubmitting] = useState(false);

  if (activePanel !== prevPanel) {
    setPrevPanel(activePanel);
    if (activePanel !== 'sheet') {
      setSheetSubmitting(false);
    }
  }

  // Piège de focus Tab / Shift+Tab et restauration du focus à la fermeture
  useEffect(() => {
    if (activePanel === null) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const previous = previousFocusRef.current;
        previousFocusRef.current = null;
        if (previous && previous.isConnected) {
          previous.focus();
        }
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      const asideEl = asideRef.current;
      if (asideEl) {
        const firstField = [
          ...asideEl.querySelectorAll<HTMLElement>(FIRST_FIELD_SELECTOR),
        ].find((el) => isElementVisibleInContainer(el, asideEl));
        if (firstField) {
          firstField.focus();
        } else {
          asideEl.focus();
        }
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const asideEl = asideRef.current;
      if (!asideEl) return;

      const dialogs = document.querySelectorAll('[role="dialog"]');
      const hasNestedDialog = Array.from(dialogs).some(
        (dialog) => dialog !== asideEl,
      );
      if (hasNestedDialog) {
        return;
      }

      const focusables = getFocusableElements(asideEl);
      if (focusables.length === 0) {
        event.preventDefault();
        asideEl.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (
          active === first ||
          active === asideEl ||
          !asideEl.contains(active)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !asideEl.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePanel]);

  if (activePanel === null) {
    return null;
  }

  const isSheet = activePanel === 'sheet';
  const closeDisabled = isSheet && sheetSubmitting;
  const title = isSheet
    ? `Fiche de synthèse — ${chapterName ?? 'Chapitre'}`
    : 'Carnet de questions';

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-neutral-950/35 backdrop-blur-[1px]"
      onClick={(event) => {
        if (!closeDisabled && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        ref={asideRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex h-full w-full max-w-lg flex-col border-l border-neutral-200 bg-white text-neutral-900 shadow-2xl outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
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
            disabled={closeDisabled}
            onClick={() => {
              if (!closeDisabled) {
                onClose();
              }
            }}
            aria-label="Fermer le panneau"
            className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <kbd className="hidden rounded border border-neutral-200 px-1.5 py-0.5 font-sans text-[10px] font-medium text-neutral-500 sm:inline-block dark:border-neutral-700 dark:text-neutral-400">
              Échap
            </kbd>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {contextLabel && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-300">
              {contextLabel}
            </div>
          )}

          {isSheet ? (
            <SheetPanelContent
              chapterId={chapterId}
              chapterName={chapterName}
              subchapterId={subchapterId}
              subchapterName={subchapterName}
              onSubmittingChange={setSheetSubmitting}
            />
          ) : (
            <QuestionPanelContent
              subjectId={subjectId}
              chapterId={chapterId}
              cardId={cardId}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
