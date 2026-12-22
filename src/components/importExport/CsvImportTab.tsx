import { useId, useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { db } from '../../db/database';
import { DEFAULT_SETTINGS } from '../../db/settings';
import { CARD_TYPE_LABEL } from '../../engine/cardValidation';
import {
  CSV_TEMPLATE_CONTENT,
  buildCardsFromCsvRows,
  parseCsvText,
  suggestCsvMapping,
  type CsvTargetField,
} from '../../engine/csvImport';
import {
  getAncestors,
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import { downloadTextFile } from '../../lib/download';
import { newId, nowIso } from '../../lib/ids';
import type { Card, HierarchyNode } from '../../types';

export interface CsvImportTabProps {
  index: NodeIndex;
}

interface ChapterSelectOption {
  id: string;
  label: string;
  sortOrder: [number, number, number, string];
}

const TARGET_FIELD_OPTIONS: Array<{ value: CsvTargetField; label: string }> = [
  { value: 'ignore', label: 'Ignorer' },
  { value: 'type', label: 'Type de carte' },
  { value: 'front', label: 'Recto / Énoncé' },
  { value: 'back', label: 'Verso / Réponse' },
  { value: 'clozeText', label: 'Texte à trous (Cloze)' },
  { value: 'hint', label: 'Indice' },
  { value: 'explanation', label: 'Explication' },
  { value: 'tags', label: 'Tags' },
  { value: 'optionA', label: 'Option A' },
  { value: 'optionB', label: 'Option B' },
  { value: 'optionC', label: 'Option C' },
  { value: 'optionD', label: 'Option D' },
  { value: 'optionE', label: 'Option E' },
  { value: 'correctOptions', label: 'Bonnes réponses (A-E)' },
];

function formatDelimiterLabel(delimiter: string): string {
  if (delimiter === '\t') return '\\t (tabulation)';
  if (delimiter === ';') return '; (point-virgule)';
  if (delimiter === ',') return ', (virgule)';
  return delimiter;
}

function getCardPreviewText(card: Card): string {
  if (card.type === 'cloze') return card.clozeText ?? '';
  return card.front ?? '';
}

export function CsvImportTab({ index }: CsvImportTabProps) {
  const chapterSelectId = useId();
  const subchapterSelectId = useId();
  const csvInputId = useId();
  const fileInputId = useId();

  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [selectedSubchapterId, setSelectedSubchapterId] = useState('');
  const [rawCsv, setRawCsv] = useState('');
  const [mappingOverrides, setMappingOverrides] = useState<
    Record<string, CsvTargetField>
  >({});

  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{
    createdCount: number;
    ignoredRowCount: number;
  } | null>(null);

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

  const parsed = useMemo(() => parseCsvText(rawCsv), [rawCsv]);

  const suggestedMapping = useMemo(
    () => suggestCsvMapping(parsed.headers),
    [parsed.headers],
  );

  const effectiveMapping = useMemo<Record<string, CsvTargetField>>(() => {
    const next: Record<string, CsvTargetField> = {};
    for (const header of parsed.headers) {
      next[header] = mappingOverrides[header] ?? suggestedMapping[header] ?? 'ignore';
    }
    return next;
  }, [mappingOverrides, parsed.headers, suggestedMapping]);

  const preview = useMemo(() => {
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      return null;
    }
    return buildCardsFromCsvRows({
      rows: parsed.rows,
      mapping: effectiveMapping,
      chapterId: effectiveChapterId || '__preview__',
      subchapterId: effectiveSubchapterId || null,
      delimiter: parsed.delimiter,
    });
  }, [
    effectiveChapterId,
    effectiveMapping,
    effectiveSubchapterId,
    parsed.delimiter,
    parsed.headers.length,
    parsed.rows,
  ]);

  const handleDownloadTemplate = () => {
    downloadTextFile(
      'reviso-modele.csv',
      `\uFEFF${CSV_TEMPLATE_CONTENT}`,
      'text/csv;charset=utf-8',
    );
  };

  const handleCsvTextUpdate = (nextText: string) => {
    setRawCsv(nextText);
    setMappingOverrides({});
    setImportError(null);
    setImportSummary(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      handleCsvTextUpdate(text);
    } catch {
      setImportError('Impossible de lire le fichier CSV sélectionné.');
    }
  };

  const handleImport = async () => {
    if (!effectiveChapterId || importing || parsed.rows.length === 0) return;

    setImporting(true);
    setImportError(null);
    setImportSummary(null);

    try {
      const built = buildCardsFromCsvRows({
        rows: parsed.rows,
        mapping: effectiveMapping,
        chapterId: effectiveChapterId,
        subchapterId: effectiveSubchapterId || null,
        delimiter: parsed.delimiter,
      });

      if (built.validCards.length === 0) {
        setImportError("Aucune carte valide à importer.");
        return;
      }

      const freshTimestamp = nowIso();
      const cardsToInsert: Card[] = built.validCards.map((card) => ({
        ...card,
        id: newId(),
        seenInClass: true,
        createdAt: freshTimestamp,
        updatedAt: freshTimestamp,
      }));

      await db.transaction(
        'rw',
        [db.hierarchyNodes, db.cards, db.appSettings],
        async () => {
          const chapter = await db.hierarchyNodes.get(effectiveChapterId);
          if (!chapter || chapter.type !== 'chapter') {
            throw new Error('Chapitre de destination introuvable.');
          }
          if (effectiveSubchapterId) {
            const sub = await db.hierarchyNodes.get(effectiveSubchapterId);
            if (
              !sub ||
              sub.type !== 'subchapter' ||
              sub.parentId !== effectiveChapterId
            ) {
              throw new Error(
                'Sous-chapitre de destination invalide pour ce chapitre.',
              );
            }
          }

          await db.cards.bulkPut(cardsToInsert);

          const currentSettings =
            (await db.appSettings.get('settings')) ??
            structuredClone(DEFAULT_SETTINGS);
          await db.appSettings.put({
            ...currentSettings,
            id: 'settings',
            cardsCreatedSinceBackup:
              currentSettings.cardsCreatedSinceBackup + cardsToInsert.length,
          });
        },
      );

      setRawCsv('');
      setMappingOverrides({});
      setImportSummary({
        createdCount: cardsToInsert.length,
        ignoredRowCount: built.rowErrors.length,
      });
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : "Échec de l'import CSV.";
      setImportError(detail);
    } finally {
      setImporting(false);
    }
  };

  const validCount = preview?.validCards.length ?? 0;
  const canImport =
    Boolean(effectiveChapterId) && validCount > 0 && !importing;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-neutral-100">
              <FileSpreadsheet
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              Import tableur (CSV Excel / Apple Numbers)
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Importez vos tableaux de révision (<code>;</code>, <code>,</code>{' '}
              ou tabulation) pour les formats Flashcard, Texte à trous, QCM et
              QCS.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Télécharger le modèle CSV
          </button>
        </div>
      </div>

      <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        {chapterOptions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-4 text-sm text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950/50 dark:text-neutral-300">
            Aucun chapitre actif dans votre programme.{' '}
            <Link
              to="/programme"
              className="font-medium underline underline-offset-2"
            >
              Créer un chapitre dans Programme
            </Link>{' '}
            pour pouvoir importer des cartes.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor={chapterSelectId}
                className="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-200"
              >
                Chapitre de destination
              </label>
              <select
                id={chapterSelectId}
                value={effectiveChapterId}
                onChange={(event) => {
                  setSelectedChapterId(event.target.value);
                  setSelectedSubchapterId('');
                  setImportError(null);
                  setImportSummary(null);
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:ring-neutral-700"
              >
                <option value="">— Sélectionner un chapitre —</option>
                {chapterOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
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
                    setImportError(null);
                    setImportSummary(null);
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
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={csvInputId}
              className="text-sm font-medium text-neutral-700 dark:text-neutral-200"
            >
              Coller un CSV ou charger un fichier
            </label>

            <label
              htmlFor={fileInputId}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-within:ring-2 focus-within:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Charger un fichier .csv
              <input
                id={fileInputId}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={(event) => void handleFileChange(event)}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            id={csvInputId}
            rows={7}
            value={rawCsv}
            onChange={(event) => handleCsvTextUpdate(event.target.value)}
            placeholder={
              'type;front;back;tags\nflashcard;Quelle est la formule de l’eau ?;$\\ce{H2O}$;Chimie|Cours'
            }
            className="w-full rounded-xl border border-neutral-300 bg-white p-3 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:ring-neutral-700"
          />

          {rawCsv.trim().length > 0 && parsed.headers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-300">
              <span className="font-medium text-neutral-800 dark:text-neutral-200">
                {`Séparateur détecté : ${formatDelimiterLabel(parsed.delimiter)}`}
              </span>
              <span>
                {parsed.headers.length} colonne(s) · {parsed.rows.length}{' '}
                ligne(s)
              </span>
            </div>
          )}
        </div>

        {parsed.parseErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            <p className="font-semibold">Avertissements de lecture CSV :</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {parsed.parseErrors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {parsed.headers.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Correspondance des colonnes
            </h3>
            <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-300">
                  <tr>
                    <th className="px-3 py-2 font-medium">Colonne CSV</th>
                    <th className="px-3 py-2 font-medium">Exemple (ligne 2)</th>
                    <th className="px-3 py-2 font-medium">Champ Reviso</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {parsed.headers.map((header) => {
                    const sample = parsed.rows[0]?.[header] ?? '';
                    const mappedField = effectiveMapping[header] ?? 'ignore';
                    return (
                      <tr key={header}>
                        <td className="px-3 py-2 font-mono font-medium text-neutral-900 dark:text-neutral-100">
                          {header}
                        </td>
                        <td className="max-w-[14rem] truncate px-3 py-2 text-neutral-500 dark:text-neutral-400">
                          {sample || '—'}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Champ cible pour ${header}`}
                            value={mappedField}
                            onChange={(event) => {
                              const nextField = event.target
                                .value as CsvTargetField;
                              setMappingOverrides((prev) => ({
                                ...prev,
                                [header]: nextField,
                              }));
                            }}
                            className="w-full min-w-[11rem] rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                          >
                            {TARGET_FIELD_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {preview && (
          <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Aperçu de l&apos;import
              </h3>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {validCount} carte(s) valide(s)
              </span>
            </div>

            {preview.warnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <ul className="space-y-1">
                  {preview.warnings.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            )}

            {preview.rowErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                <p className="font-semibold">
                  {preview.rowErrors.length} ligne(s) ignorée(s) :
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.rowErrors.map((err) => (
                    <li key={err.rowNumber}>
                      Ligne {err.rowNumber} : {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.validCards.length > 0 && (
              <ul className="space-y-1.5">
                {preview.validCards.slice(0, 3).map((card, idx) => (
                  <li
                    key={card.id || idx}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <span className="truncate text-neutral-800 dark:text-neutral-200">
                      {getCardPreviewText(card)}
                    </span>
                    <span className="shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {CARD_TYPE_LABEL[card.type]}
                    </span>
                  </li>
                ))}
                {preview.validCards.length > 3 && (
                  <li className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    + {preview.validCards.length - 3} autre(s) carte(s) valide(s)
                  </li>
                )}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!canImport}
            onClick={() => void handleImport()}
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            {importing ? 'Import en cours…' : 'Importer'}
          </button>

          {!effectiveChapterId && validCount > 0 && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Sélectionnez un chapitre de destination pour lancer l&apos;import.
            </p>
          )}
        </div>

        {importError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            {importError}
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
              <p className="font-semibold">Import CSV terminé avec succès</p>
              <p className="mt-0.5 text-xs">
                {importSummary.createdCount} carte(s) créée(s)
                {importSummary.ignoredRowCount > 0
                  ? ` · ${importSummary.ignoredRowCount} ligne(s) invalide(s) ignorée(s)`
                  : ''}
                .
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
