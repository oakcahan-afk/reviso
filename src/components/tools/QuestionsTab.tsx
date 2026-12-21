import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  HelpCircle,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  QuestionError,
  createQuestion,
  deleteQuestion,
  updateQuestion,
} from '../../db/questions';
import {
  collectActiveSubjects,
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import type { Question } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';

type QuestionStatusFilter = 'pending' | 'resolved' | 'all';

const STATUS_FILTERS: readonly { id: QuestionStatusFilter; label: string }[] = [
  { id: 'pending', label: 'En attente' },
  { id: 'resolved', label: 'Résolues' },
  { id: 'all', label: 'Toutes' },
];

interface QuestionCardProps {
  question: Question;
  index: NodeIndex;
  onRequestDelete: (question: Question) => void;
}

function QuestionCard({
  question,
  index,
  onRequestDelete,
}: QuestionCardProps) {
  const answerInputId = useId();
  const serverAnswer = question.answer ?? '';

  const [prevServerAnswer, setPrevServerAnswer] = useState(serverAnswer);
  const [answerDraft, setAnswerDraft] = useState(serverAnswer);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [togglingResolved, setTogglingResolved] = useState(false);
  const [answerSaved, setAnswerSaved] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  if (serverAnswer !== prevServerAnswer) {
    setPrevServerAnswer(serverAnswer);
    setAnswerDraft(serverAnswer);
    if (serverAnswer !== answerDraft.trim()) {
      setAnswerSaved(false);
    }
  }

  const subjectNode = index.byId.get(question.subjectId);
  const chapterNode = question.chapterId
    ? index.byId.get(question.chapterId)
    : undefined;
  const contextLabel = `${subjectNode?.name ?? 'Matière supprimée'}${
    chapterNode ? ` › ${chapterNode.name}` : ''
  }`;

  const handleSaveAnswer = async (event: FormEvent) => {
    event.preventDefault();
    if (savingAnswer) return;
    setSavingAnswer(true);
    setCardError(null);
    setAnswerSaved(false);
    try {
      await updateQuestion(question.id, { answer: answerDraft });
      setAnswerSaved(true);
    } catch (err) {
      setCardError(
        err instanceof QuestionError
          ? err.message
          : "Impossible d'enregistrer la réponse.",
      );
    } finally {
      setSavingAnswer(false);
    }
  };

  const handleToggleResolved = async () => {
    if (togglingResolved) return;
    setTogglingResolved(true);
    setCardError(null);
    try {
      await updateQuestion(question.id, { resolved: !question.resolved });
    } catch (err) {
      setCardError(
        err instanceof QuestionError
          ? err.message
          : 'Impossible de mettre à jour le statut.',
      );
    } finally {
      setTogglingResolved(false);
    }
  };

  return (
    <li
      className={`space-y-3 rounded-2xl border p-4 transition-colors ${
        question.resolved
          ? 'border-neutral-200/80 bg-neutral-50/70 dark:border-neutral-800/80 dark:bg-neutral-900/30'
          : 'border-neutral-200/90 bg-white dark:border-neutral-800 dark:bg-neutral-900/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-xs font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300">
            {subjectNode?.color && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: subjectNode.color }}
              />
            )}
            <span>{contextLabel}</span>
          </span>

          {question.cardId && (
            <span className="inline-flex items-center rounded-lg bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
              Carte liée
            </span>
          )}

          <span
            className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium ${
              question.resolved
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
            }`}
          >
            {question.resolved ? 'Résolue' : 'En attente'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={togglingResolved}
            onClick={() => void handleToggleResolved()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {question.resolved ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Rouvrir
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Marquer résolue
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onRequestDelete(question)}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Supprimer
          </button>
        </div>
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

      <form
        noValidate
        onSubmit={(event) => void handleSaveAnswer(event)}
        className="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800"
      >
        <label
          htmlFor={answerInputId}
          className="block text-xs font-medium text-neutral-600 dark:text-neutral-400"
        >
          Réponse / notes
        </label>
        <textarea
          id={answerInputId}
          rows={2}
          value={answerDraft}
          onChange={(event) => {
            setAnswerDraft(event.target.value);
            if (answerSaved) setAnswerSaved(false);
            if (cardError) setCardError(null);
          }}
          placeholder="Notez la réponse obtenue en cours, en TD ou après recherche…"
          className="w-full resize-y rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
        />

        {cardError && (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {cardError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {answerSaved ? 'Réponse enregistrée.' : ''}
          </span>
          <button
            type="submit"
            disabled={savingAnswer}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {savingAnswer ? 'Enregistrement…' : 'Enregistrer la réponse'}
          </button>
        </div>
      </form>
    </li>
  );
}

export function QuestionsTab({ index }: { index: NodeIndex }) {
  const formHeadingId = useId();
  const subjectFieldId = useId();
  const chapterFieldId = useId();
  const textFieldId = useId();
  const filterSubjectId = useId();

  const questions = useLiveQuery(() => db.questions.toArray());

  const activeSubjects = useMemo(() => collectActiveSubjects(index), [index]);

  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [formChapterId, setFormChapterId] = useState<string>('');
  const [questionText, setQuestionText] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [filterStatus, setFilterStatus] =
    useState<QuestionStatusFilter>('pending');

  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const effectiveFormSubjectId = activeSubjects.some(
    (subject) => subject.id === formSubjectId,
  )
    ? formSubjectId
    : (activeSubjects[0]?.id ?? '');

  const chaptersForFormSubject = useMemo(() => {
    if (!effectiveFormSubjectId) return [];
    return getChildren(index, effectiveFormSubjectId).filter((node) => {
      if (node.type !== 'chapter') return false;
      const state = getNodeEffectiveState(index, node.id);
      return !state.archived && !state.archivedInherited;
    });
  }, [index, effectiveFormSubjectId]);

  const effectiveFormChapterId = chaptersForFormSubject.some(
    (ch) => ch.id === formChapterId,
  )
    ? formChapterId
    : '';

  const effectiveFilterSubject =
    filterSubject === 'all' ||
    activeSubjects.some((subject) => subject.id === filterSubject)
      ? filterSubject
      : 'all';

  const pendingCount = useMemo(() => {
    if (!questions) return 0;
    let count = 0;
    for (const q of questions) {
      if (!q.resolved) count += 1;
    }
    return count;
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    if (!questions) return [];
    return questions
      .filter((q) => {
        if (
          effectiveFilterSubject !== 'all' &&
          q.subjectId !== effectiveFilterSubject
        ) {
          return false;
        }
        if (filterStatus === 'pending') return !q.resolved;
        if (filterStatus === 'resolved') return q.resolved;
        return true;
      })
      .sort((a, b) => {
        if (a.resolved !== b.resolved) {
          return a.resolved ? 1 : -1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [questions, effectiveFilterSubject, filterStatus]);

  const handleCreateQuestion = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || !effectiveFormSubjectId) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await createQuestion({
        subjectId: effectiveFormSubjectId,
        chapterId: effectiveFormChapterId || undefined,
        text: questionText,
      });
      setQuestionText('');
    } catch (err) {
      setFormError(
        err instanceof QuestionError
          ? err.message
          : "Impossible d'ajouter la question.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteQuestion(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof QuestionError
          ? err.message
          : 'Impossible de supprimer la question.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section
        aria-labelledby={formHeadingId}
        className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2
              id={formHeadingId}
              className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Carnet de questions
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Centralisez les points à éclaircir en cours, en TD ou avec vos
              enseignants.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {pendingCount} en attente
          </span>
        </div>

        {activeSubjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-4 text-sm text-neutral-600 dark:border-neutral-700 dark:bg-neutral-950/40 dark:text-neutral-300">
            Aucune matière active pour le moment. Créez d&apos;abord une matière
            dans{' '}
            <Link
              to="/programme"
              className="font-medium text-neutral-900 underline underline-offset-2 hover:text-neutral-700 dark:text-neutral-100 dark:hover:text-neutral-300"
            >
              Programme
            </Link>{' '}
            pour ajouter des questions.
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(event) => void handleCreateQuestion(event)}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor={subjectFieldId}
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Matière
                </label>
                <select
                  id={subjectFieldId}
                  value={effectiveFormSubjectId}
                  onChange={(event) => {
                    setFormSubjectId(event.target.value);
                    setFormChapterId('');
                  }}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  {activeSubjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={chapterFieldId}
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Chapitre (optionnel)
                </label>
                <select
                  id={chapterFieldId}
                  value={effectiveFormChapterId}
                  onChange={(event) => setFormChapterId(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <option value="">Aucun chapitre</option>
                  {chaptersForFormSubject.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      {chapter.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={textFieldId}
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Question
              </label>
              <textarea
                id={textFieldId}
                rows={3}
                value={questionText}
                onChange={(event) => {
                  setQuestionText(event.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Notez une question précise à poser ou à vérifier plus tard…"
                className="w-full resize-y rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
            </div>

            {formError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-600 dark:text-red-400"
              >
                {formError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Ajout…' : 'Ajouter la question'}
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 sm:flex-row sm:items-end sm:justify-between dark:border-neutral-800 dark:bg-neutral-900/40">
        <div className="space-y-1 sm:min-w-56">
          <label
            htmlFor={filterSubjectId}
            className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
          >
            Filtrer par matière
          </label>
          <select
            id={filterSubjectId}
            value={effectiveFilterSubject}
            onChange={(event) => setFilterSubject(event.target.value)}
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
          >
            <option value="all">Toutes les matières</option>
            {activeSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filtrer par statut"
          className="inline-flex self-start rounded-xl bg-neutral-100 p-1 sm:self-auto dark:bg-neutral-800/80"
        >
          {STATUS_FILTERS.map((statusOption) => {
            const active = filterStatus === statusOption.id;
            return (
              <button
                key={statusOption.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilterStatus(statusOption.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                  active
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-neutral-100'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                }`}
              >
                {statusOption.label}
              </button>
            );
          })}
        </div>
      </div>

      {questions === undefined ? (
        <p className="py-4 text-sm text-neutral-500 dark:text-neutral-400">
          Chargement…
        </p>
      ) : filteredQuestions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/40 dark:text-neutral-400">
          {questions.length === 0
            ? 'Aucune question enregistrée pour le moment.'
            : 'Aucune question ne correspond aux filtres sélectionnés.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredQuestions.map((question) => (
            <QuestionCard
              key={question.id}
              question={question}
              index={index}
              onRequestDelete={(q) => {
                setDeleteError(null);
                setDeleteTarget(q);
              }}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Supprimer la question"
        description="Supprimer cette question du carnet ? Cette action est irréversible."
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        destructive
        loading={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}
