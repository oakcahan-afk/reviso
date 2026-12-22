import { useId, useState } from 'react';
import { Check, FileText, Image as ImageIcon } from 'lucide-react';
import { CARD_TYPE_LABEL } from '../../engine/cardValidation';
import type {
  CardConflict,
  ConflictResolution,
  SheetConflict,
} from '../../engine/deckMerge';
import type { Card, StudySheet } from '../../types';
import { MathText } from '../common/MathText';
import { Modal } from '../common/Modal';
import { MarkdownMathPreview } from '../sheets/MarkdownMathPreview';

export interface ConflictResolutionModalProps {
  open: boolean;
  cardConflicts: CardConflict[];
  sheetConflicts: SheetConflict[];
  submitting?: boolean;
  onConfirm: (res: {
    cards: Record<string, ConflictResolution>;
    sheets: Record<string, ConflictResolution>;
  }) => Promise<void> | void;
  onCancel: () => void;
}

function CardConflictVersion({
  card,
  heading,
  isIncoming,
}: {
  card: Card;
  heading: string;
  isIncoming: boolean;
}) {
  const mediaCount =
    (card.frontMediaIds?.length ?? 0) +
    (card.backMediaIds?.length ?? 0) +
    (card.occlusionImageId ? 1 : 0);

  const sortedSteps = card.guidedSteps
    ? [...card.guidedSteps].sort((a, b) => a.order - b.order)
    : [];

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl border p-3.5 text-sm ${
        isIncoming
          ? 'border-sky-200 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20'
          : 'border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-950/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 pb-2 dark:border-neutral-800">
        <span className="text-xs font-semibold uppercase tracking-wide text-neutral-700 dark:text-neutral-200">
          {heading}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md bg-neutral-200/80 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            {CARD_TYPE_LABEL[card.type]}
          </span>
          {mediaCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-neutral-200/70 px-1.5 py-0.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
              <ImageIcon className="h-3 w-3" aria-hidden="true" />
              {mediaCount}
            </span>
          )}
        </div>
      </div>

      {card.front && (
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {card.type === 'flashcard' ? 'Recto' : 'Énoncé'}
          </p>
          <div className="mt-0.5 text-neutral-900 dark:text-neutral-100">
            <MathText text={card.front} />
          </div>
        </div>
      )}

      {card.back && (
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {card.type === 'guided' ? 'Réponse finale' : 'Verso'}
          </p>
          <div className="mt-0.5 text-neutral-900 dark:text-neutral-100">
            <MathText text={card.back} />
          </div>
        </div>
      )}

      {card.clozeText && (
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Texte à trous
          </p>
          <div className="mt-0.5 text-neutral-900 dark:text-neutral-100">
            <MathText text={card.clozeText} />
          </div>
        </div>
      )}

      {card.options && card.options.length > 0 && (
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Propositions
          </p>
          <ul className="mt-1 space-y-1">
            {card.options.map((opt) => (
              <li
                key={opt.id}
                className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                  opt.isCorrect
                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100'
                    : 'border-neutral-200 bg-white/70 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-300'
                }`}
              >
                <div className="flex items-start gap-1.5">
                  <span className="font-semibold">{opt.id}.</span>
                  <span className="flex-1">
                    <MathText text={opt.text} />
                  </span>
                  {opt.isCorrect && (
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-label="Correcte"
                    />
                  )}
                </div>
                {opt.explanation && (
                  <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <MathText text={opt.explanation} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {sortedSteps.length > 0 && (
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Étapes guidées ({sortedSteps.length})
          </p>
          <ol className="mt-1 space-y-1.5">
            {sortedSteps.map((step, idx) => (
              <li
                key={step.id}
                className="rounded-lg border border-neutral-200 bg-white/70 px-2.5 py-1.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
              >
                <span className="font-semibold text-neutral-600 dark:text-neutral-300">
                  Étape {idx + 1} :{' '}
                </span>
                {step.prompt && <MathText text={step.prompt} />}
                {step.solution && (
                  <div className="mt-0.5 text-neutral-600 dark:text-neutral-300">
                    → <MathText text={step.solution} />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {card.type === 'occlusion' && (
        <div className="text-xs text-neutral-700 dark:text-neutral-300">
          <span className="font-medium">Zones d&apos;occlusion : </span>
          {card.occlusionRects?.length ?? 0} zone(s) (
          {card.occlusionMode === 'all_at_once'
            ? 'Toutes en même temps'
            : 'Une par une'}
          )
        </div>
      )}

      {card.hint && (
        <div className="text-xs text-neutral-700 dark:text-neutral-300">
          <span className="font-medium text-neutral-500 dark:text-neutral-400">
            Indice :{' '}
          </span>
          <MathText text={card.hint} />
        </div>
      )}

      {card.explanation && (
        <div className="text-xs text-neutral-700 dark:text-neutral-300">
          <span className="font-medium text-neutral-500 dark:text-neutral-400">
            Explication :{' '}
          </span>
          <MathText text={card.explanation} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        {card.tags.length > 0 ? (
          card.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-neutral-200/80 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
            >
              {tag}
            </span>
          ))
        ) : (
          <span className="text-[11px] italic text-neutral-400 dark:text-neutral-500">
            Aucun tag
          </span>
        )}
      </div>
    </div>
  );
}

function SheetConflictVersion({
  sheet,
  heading,
  isIncoming,
}: {
  sheet: StudySheet;
  heading: string;
  isIncoming: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl border p-3.5 text-sm ${
        isIncoming
          ? 'border-sky-200 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20'
          : 'border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-950/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 pb-2 dark:border-neutral-800">
        <span className="text-xs font-semibold uppercase tracking-wide text-neutral-700 dark:text-neutral-200">
          {heading}
        </span>
        {sheet.mediaIds.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-neutral-200/70 px-1.5 py-0.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            <ImageIcon className="h-3 w-3" aria-hidden="true" />
            {sheet.mediaIds.length}
          </span>
        )}
      </div>

      <p className="font-semibold text-neutral-900 dark:text-neutral-100">
        {sheet.title}
      </p>

      <div className="max-h-56 overflow-y-auto rounded-lg border border-neutral-200/70 bg-white/80 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
        <MarkdownMathPreview content={sheet.contentMarkdown} />
      </div>
    </div>
  );
}

function ConflictResolutionBody({
  cardConflicts,
  sheetConflicts,
  submitting,
  onConfirm,
  onCancel,
}: Omit<ConflictResolutionModalProps, 'open'>) {
  const formId = useId();
  const [cardChoices, setCardChoices] = useState<
    Record<string, ConflictResolution>
  >({});
  const [sheetChoices, setSheetChoices] = useState<
    Record<string, ConflictResolution>
  >({});

  const getCardChoice = (cardId: string): ConflictResolution =>
    cardChoices[cardId] ?? 'keep_local';
  const getSheetChoice = (key: string): ConflictResolution =>
    sheetChoices[key] ?? 'keep_local';

  const applyBatchChoice = (choice: ConflictResolution) => {
    const nextCards: Record<string, ConflictResolution> = {};
    for (const conflict of cardConflicts) {
      nextCards[conflict.cardId] = choice;
    }
    const nextSheets: Record<string, ConflictResolution> = {};
    for (const conflict of sheetConflicts) {
      nextSheets[conflict.key] = choice;
    }
    setCardChoices(nextCards);
    setSheetChoices(nextSheets);
  };

  const handleConfirm = async () => {
    const cards: Record<string, ConflictResolution> = {};
    for (const conflict of cardConflicts) {
      cards[conflict.cardId] = getCardChoice(conflict.cardId);
    }
    const sheets: Record<string, ConflictResolution> = {};
    for (const conflict of sheetConflicts) {
      sheets[conflict.key] = getSheetChoice(conflict.key);
    }
    await onConfirm({ cards, sheets });
  };

  const totalConflicts = cardConflicts.length + sheetConflicts.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-sm dark:border-amber-900/60 dark:bg-amber-950/30">
        <p className="text-amber-950 dark:text-amber-100">
          <strong>{totalConflicts} conflit(s)</strong> détecté(s) (
          {cardConflicts.length} carte(s), {sheetConflicts.length} fiche(s)).
          Par défaut, vos versions locales sont conservées.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => applyBatchChoice('keep_local')}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Tout garder
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => applyBatchChoice('use_incoming')}
            className="rounded-lg border border-neutral-900 bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            Tout remplacer
          </button>
        </div>
      </div>

      {cardConflicts.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Cartes en conflit ({cardConflicts.length})
          </h3>
          {cardConflicts.map((conflict, index) => {
            const choice = getCardChoice(conflict.cardId);
            const radioName = `${formId}-card-${conflict.cardId}`;
            return (
              <fieldset
                key={conflict.cardId}
                className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Carte #{index + 1} · {CARD_TYPE_LABEL[conflict.existing.type]}
                  </legend>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name={radioName}
                        value="keep_local"
                        checked={choice === 'keep_local'}
                        disabled={submitting}
                        onChange={() =>
                          setCardChoices((prev) => ({
                            ...prev,
                            [conflict.cardId]: 'keep_local',
                          }))
                        }
                        className="accent-neutral-900 dark:accent-neutral-100"
                      />
                      Garder ma version
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name={radioName}
                        value="use_incoming"
                        checked={choice === 'use_incoming'}
                        disabled={submitting}
                        onChange={() =>
                          setCardChoices((prev) => ({
                            ...prev,
                            [conflict.cardId]: 'use_incoming',
                          }))
                        }
                        className="accent-neutral-900 dark:accent-neutral-100"
                      />
                      Remplacer par la nouvelle
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <CardConflictVersion
                    card={conflict.existing}
                    heading="Ma version"
                    isIncoming={false}
                  />
                  <CardConflictVersion
                    card={conflict.incoming}
                    heading="Nouvelle version"
                    isIncoming
                  />
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      {sheetConflicts.length > 0 && (
        <div className="space-y-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            <FileText className="h-4 w-4" aria-hidden="true" />
            Fiches de synthèse en conflit ({sheetConflicts.length})
          </h3>
          {sheetConflicts.map((conflict, index) => {
            const choice = getSheetChoice(conflict.key);
            const radioName = `${formId}-sheet-${conflict.key}`;
            return (
              <fieldset
                key={conflict.key}
                className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Fiche #{index + 1}
                  </legend>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name={radioName}
                        value="keep_local"
                        checked={choice === 'keep_local'}
                        disabled={submitting}
                        onChange={() =>
                          setSheetChoices((prev) => ({
                            ...prev,
                            [conflict.key]: 'keep_local',
                          }))
                        }
                        className="accent-neutral-900 dark:accent-neutral-100"
                      />
                      Garder ma fiche
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name={radioName}
                        value="use_incoming"
                        checked={choice === 'use_incoming'}
                        disabled={submitting}
                        onChange={() =>
                          setSheetChoices((prev) => ({
                            ...prev,
                            [conflict.key]: 'use_incoming',
                          }))
                        }
                        className="accent-neutral-900 dark:accent-neutral-100"
                      />
                      Remplacer par la nouvelle
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <SheetConflictVersion
                    sheet={conflict.existing}
                    heading="Ma fiche"
                    isIncoming={false}
                  />
                  <SheetConflictVersion
                    sheet={conflict.incoming}
                    heading="Nouvelle fiche"
                    isIncoming
                  />
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="rounded-xl border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleConfirm()}
          className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {submitting ? 'Application…' : 'Appliquer la sélection'}
        </button>
      </div>
    </div>
  );
}

export function ConflictResolutionModal({
  open,
  cardConflicts,
  sheetConflicts,
  submitting = false,
  onConfirm,
  onCancel,
}: ConflictResolutionModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Résolution des conflits"
      size="xl"
      closeDisabled={submitting}
    >
      {open ? (
        <ConflictResolutionBody
          cardConflicts={cardConflicts}
          sheetConflicts={sheetConflicts}
          submitting={submitting}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : null}
    </Modal>
  );
}
