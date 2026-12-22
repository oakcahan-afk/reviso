import { useId, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileJson,
  Sparkles,
  Upload,
} from 'lucide-react';
import { applyDeckMerge, type ApplyDeckMergeResult } from '../../db/backup';
import { db } from '../../db/database';
import { CARD_TYPE_LABEL } from '../../engine/cardValidation';
import {
  planDeckMerge,
  type ConflictResolution,
  type ConflictStrategy,
  type DeckMergePlan,
} from '../../engine/deckMerge';
import {
  generateAiPrompt,
  parseDeckOrAiJson,
} from '../../engine/deckSchema';
import {
  getAncestors,
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import type { CardType, HierarchyNode } from '../../types';
import { ConflictResolutionModal } from './ConflictResolutionModal';

export interface AiJsonImportTabProps {
  index: NodeIndex;
}

interface ChapterSelectOption {
  id: string;
  label: string;
  sortOrder: [number, number, number, string];
}

const CARD_TYPES_ORDER: CardType[] = [
  'flashcard',
  'cloze',
  'qcm',
  'qcs',
  'occlusion',
  'guided',
];

const STRATEGY_OPTIONS: Array<{
  value: ConflictStrategy;
  label: string;
  description: string;
}> = [
  {
    value: 'ask',
    label: 'Me demander en cas de conflit',
    description:
      'Ouvre le comparateur côte à côte si une carte ou fiche locale diffère.',
  },
  {
    value: 'update',
    label: 'Mettre à jour en conservant la progression',
    description:
      'Remplace le contenu des cartes existantes tout en gardant votre historique FSRS.',
  },
  {
    value: 'skip',
    label: 'Ignorer les cartes déjà présentes',
    description:
      'N’ajoute que les nouvelles cartes et fiches sans modifier l’existant.',
  },
];

export function AiJsonImportTab({ index }: AiJsonImportTabProps) {
  const chapterSelectId = useId();
  const subchapterSelectId = useId();
  const jsonInputId = useId();
  const fileInputId = useId();
  const strategyGroupName = useId();

  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [selectedSubchapterId, setSelectedSubchapterId] = useState('');
  const [rawJson, setRawJson] = useState('');
  const [strategy, setStrategy] = useState<ConflictStrategy>('ask');

  const [copyFeedback, setCopyFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<DeckMergePlan | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] =
    useState<ApplyDeckMergeResult | null>(null);

  const chapterOptions = useMemo<ChapterSelectOption[]>(() => {
    const items: ChapterSelectOption[] = [];
    for (const node of index.byId.values()) {
      if (node.type !== 'chapter') continue;
      const eff = getNodeEffectiveState(index, node.id);
      if (eff.archived || eff.archivedInherited) continue;

      const ancestors = getAncestors(index, node.id);
      const year = ancestors.find((a) => a.type === 'year');
      const semester = ancestors.find((a) => a.type === 'semester');
      const subject = ancestors.find((a) => a.type === 'subject');
      const label = subject ? `${subject.name} › ${node.name}` : node.name;

      items.push({
        id: node.id,
        label,
        sortOrder: [
          year?.order ?? Number.MAX_SAFE_INTEGER,
          semester?.order ?? Number.MAX_SAFE_INTEGER,
          subject?.order ?? Number.MAX_SAFE_INTEGER,
          `${subject?.name ?? ''}::${String(node.order).padStart(5, '0')}::${node.name}`,
        ],
      });
    }

    items.sort((a, b) => {
      for (let i = 0; i < 3; i += 1) {
        if (a.sortOrder[i] !== b.sortOrder[i]) {
          return (a.sortOrder[i] as number) - (b.sortOrder[i] as number);
        }
      }
      return a.sortOrder[3].localeCompare(b.sortOrder[3], 'fr');
    });

    return items;
  }, [index]);

  const effectiveChapterId = useMemo(() => {
    if (!selectedChapterId) return '';
    return chapterOptions.some((c) => c.id === selectedChapterId)
      ? selectedChapterId
      : '';
  }, [chapterOptions, selectedChapterId]);

  const subchapterOptions = useMemo<HierarchyNode[]>(() => {
    if (!effectiveChapterId) return [];
    return getChildren(index, effectiveChapterId).filter((node) => {
      if (node.type !== 'subchapter') return false;
      const eff = getNodeEffectiveState(index, node.id);
      return !eff.archived && !eff.archivedInherited;
    });
  }, [effectiveChapterId, index]);

  const effectiveSubchapterId = useMemo(() => {
    if (!selectedSubchapterId) return '';
    return subchapterOptions.some((s) => s.id === selectedSubchapterId)
      ? selectedSubchapterId
      : '';
  }, [selectedSubchapterId, subchapterOptions]);

  const targetPathLabel = useMemo(() => {
    if (!effectiveChapterId) return undefined;
    const chapter = index.byId.get(effectiveChapterId);
    if (!chapter) return undefined;
    const parts = [
      ...getAncestors(index, chapter.id).map((a) => a.name),
      chapter.name,
    ];
    if (effectiveSubchapterId) {
      const sub = index.byId.get(effectiveSubchapterId);
      if (sub) {
        parts.push(sub.name);
      }
    }
    return parts.join(' › ');
  }, [effectiveChapterId, effectiveSubchapterId, index]);

  const aiPromptText = useMemo(
    () => generateAiPrompt({ targetPathLabel }),
    [targetPathLabel],
  );

  const resetAnalysis = () => {
    setParseErrors([]);
    setPlan(null);
    setImportError(null);
    setImportSummary(null);
  };

  const handleCopyPrompt = async () => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(aiPromptText);
      setCopyFeedback({
        kind: 'success',
        message: 'Prompt copié dans le presse-papiers !',
      });
    } catch {
      setPromptPreviewOpen(true);
      setCopyFeedback({
        kind: 'error',
        message:
          "Impossible de copier automatiquement — dépliez l'aperçu du prompt pour le copier manuellement.",
      });
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    resetAnalysis();
    try {
      const text = await file.text();
      setRawJson(text);
    } catch {
      setParseErrors(['Impossible de lire le fichier sélectionné.']);
    }
  };

  const handleAnalyze = async () => {
    setParseErrors([]);
    setPlan(null);
    setImportError(null);
    setImportSummary(null);

    const parsed = parseDeckOrAiJson(rawJson);
    if (!parsed.ok) {
      setParseErrors(parsed.errors);
      return;
    }

    setAnalyzing(true);
    try {
      const [existingNodes, existingCards, existingSheets] = await Promise.all([
        db.hierarchyNodes.toArray(),
        db.cards.toArray(),
        db.studySheets.toArray(),
      ]);

      const nextPlan = planDeckMerge({
        bundle: parsed.bundle,
        existingNodes,
        existingCards,
        existingSheets,
        strategy,
        fallbackChapterId: effectiveChapterId || null,
        fallbackSubchapterId: effectiveSubchapterId || null,
      });

      setPlan(nextPlan);
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Erreur lors de l’analyse.';
      setParseErrors([detail]);
    } finally {
      setAnalyzing(false);
    }
  };

  const executeMerge = async (
    targetPlan: DeckMergePlan,
    resolutions?: {
      cards: Record<string, ConflictResolution>;
      sheets: Record<string, ConflictResolution>;
    },
  ) => {
    setImporting(true);
    setImportError(null);
    try {
      // Frontière stricte SPEC.md §1.2 : un import manuel IA / JSON n'est jamais officiel.
      const result = await applyDeckMerge({
        plan: targetPlan,
        conflictResolutions: resolutions?.cards,
        sheetConflictResolutions: resolutions?.sheets,
        markAsOfficial: false,
      });
      setConflictModalOpen(false);
      setRawJson('');
      setPlan(null);
      setParseErrors([]);
      setImportSummary(result);
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : "Échec de l'import en base.";
      setConflictModalOpen(false);
      setImportError(detail);
    } finally {
      setImporting(false);
    }
  };

  const handleImportClick = async () => {
    if (!plan || plan.errors.length > 0 || importing) return;
    if (plan.conflicts.length > 0 || plan.sheetConflicts.length > 0) {
      setConflictModalOpen(true);
      return;
    }
    await executeMerge(plan);
  };

  const canImport =
    Boolean(plan) &&
    (plan?.errors.length ?? 0) === 0 &&
    !analyzing &&
    !importing;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-neutral-100">
              <Sparkles className="h-4 w-4 text-amber-500" aria-hidden="true" />
              Prompt IA Reviso &amp; Import JSON
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Copiez le prompt ci-dessous dans votre IA préférée, puis collez sa
              réponse JSON ou importez un fichier <code>.json</code> partagé.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            {copyFeedback?.kind === 'success' ? (
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            Copier le prompt prêt à l&apos;emploi
          </button>
        </div>

        {copyFeedback && (
          <p
            role="status"
            className={`mt-3 text-xs font-medium ${
              copyFeedback.kind === 'success'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {copyFeedback.message}
          </p>
        )}

        <details
          open={promptPreviewOpen}
          onToggle={(event) =>
            setPromptPreviewOpen(event.currentTarget.open)
          }
          className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950/60"
        >
          <summary className="cursor-pointer text-xs font-medium text-neutral-700 select-none dark:text-neutral-300">
            Aperçu du prompt IA
          </summary>
          <pre className="mt-2.5 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
            {aiPromptText}
          </pre>
        </details>
      </div>

      <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor={chapterSelectId}
              className="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-200"
            >
              Chapitre de destination (optionnel)
            </label>
            <select
              id={chapterSelectId}
              value={effectiveChapterId}
              onChange={(event) => {
                setSelectedChapterId(event.target.value);
                setSelectedSubchapterId('');
                resetAnalysis();
              }}
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:ring-neutral-700"
            >
              <option value="">
                — Détecter depuis le JSON (si path fourni) —
              </option>
              {chapterOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Requis si le JSON IA ne contient pas de champ <code>path</code>.
            </p>
          </div>

          {subchapterOptions.length > 0 && (
            <div>
              <label
                htmlFor={subchapterSelectId}
                className="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-200"
              >
                Sous-chapitre de destination (optionnel)
              </label>
              <select
                id={subchapterSelectId}
                value={effectiveSubchapterId}
                onChange={(event) => {
                  setSelectedSubchapterId(event.target.value);
                  resetAnalysis();
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:ring-neutral-700"
              >
                <option value="">Racine du chapitre</option>
                {subchapterOptions.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={jsonInputId}
              className="text-sm font-medium text-neutral-700 dark:text-neutral-200"
            >
              Coller le JSON généré ou un paquet .json
            </label>
            <label
              htmlFor={fileInputId}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-within:ring-2 focus-within:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Charger un fichier .json
              <input
                id={fileInputId}
                type="file"
                accept=".json,application/json"
                onChange={(event) => void handleFileChange(event)}
                className="sr-only"
              />
            </label>
          </div>
          <textarea
            id={jsonInputId}
            rows={8}
            value={rawJson}
            onChange={(event) => {
              setRawJson(event.target.value);
              resetAnalysis();
            }}
            placeholder='{"cards": [{"type": "flashcard", "front": "...", "back": "..."}]}'
            className="w-full rounded-xl border border-neutral-300 bg-white p-3 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:ring-neutral-700"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
            En cas de carte ou fiche déjà présente (même UUID)
          </legend>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {STRATEGY_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                  strategy === opt.value
                    ? 'border-neutral-900 bg-neutral-50 dark:border-neutral-100 dark:bg-neutral-800/60'
                    : 'border-neutral-200 hover:bg-neutral-50/70 dark:border-neutral-800 dark:hover:bg-neutral-800/30'
                }`}
              >
                <input
                  type="radio"
                  name={strategyGroupName}
                  value={opt.value}
                  checked={strategy === opt.value}
                  onChange={() => {
                    setStrategy(opt.value);
                    resetAnalysis();
                  }}
                  className="mt-0.5 accent-neutral-900 dark:accent-neutral-100"
                />
                <span>
                  <span className="block font-medium text-neutral-900 dark:text-neutral-100">
                    {opt.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">
                    {opt.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={analyzing || importing}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <FileJson className="h-4 w-4" aria-hidden="true" />
            {analyzing ? 'Analyse…' : 'Analyser'}
          </button>

          <button
            type="button"
            disabled={!canImport}
            onClick={() => void handleImportClick()}
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            {importing ? 'Import en cours…' : 'Importer'}
          </button>
        </div>

        {parseErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            <p className="font-semibold">Impossible d&apos;importer ce JSON :</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
              {parseErrors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {importError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            {importError}
          </div>
        )}

        {plan && (
          <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/50">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Aperçu avant import
            </h3>

            {plan.errors.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                <ul className="list-disc space-y-1 pl-4">
                  {plan.errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {plan.warnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <ul className="space-y-1">
                  {plan.warnings.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {CARD_TYPES_ORDER.filter((t) => plan.countsByType[t] > 0).map(
                (type) => (
                  <span
                    key={type}
                    className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                  >
                    {CARD_TYPE_LABEL[type]} : {plan.countsByType[type]}
                  </span>
                ),
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 text-xs font-medium text-neutral-700 sm:grid-cols-2 md:grid-cols-4 dark:text-neutral-300">
              <p>{`${plan.nodesToCreate.length} nœud(s) à créer`}</p>
              <p>{`${plan.cardsToCreate.length} carte(s) à créer`}</p>
              <p>{`${plan.cardsToUpdate.length} carte(s) à mettre à jour`}</p>
              <p>{`${plan.cardsSkipped} carte(s) ignorée(s)`}</p>
              <p>{`${plan.conflicts.length} carte(s) en conflit`}</p>
              <p>{`${plan.sheetsToCreate.length} fiche(s) à créer`}</p>
              <p>{`${plan.sheetsToUpdate.length} fiche(s) à mettre à jour`}</p>
              <p>{`${plan.sheetConflicts.length} fiche(s) en conflit`}</p>
            </div>
          </div>
        )}

        {importSummary && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Import terminé avec succès</p>
              <p className="mt-0.5 text-xs">
                {importSummary.cardsCreated} carte(s) créée(s),{' '}
                {importSummary.cardsUpdated} mise(s) à jour,{' '}
                {importSummary.cardsSkipped} ignorée(s) ·{' '}
                {importSummary.sheetsCreated} fiche(s) créée(s),{' '}
                {importSummary.sheetsUpdated} mise(s) à jour ·{' '}
                {importSummary.nodesCreated} nœud(s) créé(s).
              </p>
            </div>
          </div>
        )}
      </div>

      <ConflictResolutionModal
        open={conflictModalOpen}
        cardConflicts={plan?.conflicts ?? []}
        sheetConflicts={plan?.sheetConflicts ?? []}
        submitting={importing}
        onCancel={() => {
          if (!importing) {
            setConflictModalOpen(false);
          }
        }}
        onConfirm={async (res) => {
          if (!plan) return;
          await executeMerge(plan, res);
        }}
      />
    </div>
  );
}
