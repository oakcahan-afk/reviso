import { Fragment, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, FileText } from 'lucide-react';
import { db } from '../../db/database';
import { setManualMastery, setOffAnkiTasks } from '../../db/hierarchy';
import { findSheetForNode } from '../../db/studySheets';
import { countAnnalesByNode } from '../../engine/annales';
import {
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import {
  MASTERY_LEVELS,
  computeNodeMastery,
  type MasteryLevel,
  type NodeMasteryStats,
} from '../../engine/mastery';
import type {
  Card,
  CardProgress,
  HierarchyNode,
  StudySheet,
} from '../../types';
import { StudySheetModal } from '../sheets/StudySheetModal';
import { MasteryPicker } from './MasteryBadge';

export interface MasteryTableViewProps {
  index: NodeIndex;
  showArchived: boolean;
  onNavigateToNode: (id: string) => void;
}

interface TableRowItem {
  node: HierarchyNode;
  isSubchapter: boolean;
  chapterId: string;
  subchapterId: string | null;
  stats: NodeMasteryStats;
  isArchived: boolean;
  isPaused: boolean;
  hasSheet: boolean;
}

interface SubjectGroup {
  subject: HierarchyNode;
  semesterName: string;
  isSubjectArchived: boolean;
  rows: TableRowItem[];
}

interface SheetModalTarget {
  chapterId: string;
  subchapterId: string | null;
  nodeName: string;
}

const EMPTY_CARDS: Card[] = [];
const EMPTY_PROGRESS: CardProgress[] = [];
const EMPTY_SHEETS: StudySheet[] = [];
const MS_PER_DAY = 86_400_000;

function formatRelativeReviewDate(isoDate: string | null, now: Date): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';

  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
  );
  const diffDays = Math.round(
    (startOfNow.getTime() - startOfDate.getTime()) / MS_PER_DAY,
  );

  if (diffDays <= 0) return "Aujourd'hui";
  if (diffDays === 1) return 'Hier';
  if (diffDays < 30) return `Il y a ${diffDays} j`;
  if (diffDays < 365) return `Il y a ${Math.floor(diffDays / 30)} mois`;
  const years = Math.floor(diffDays / 365);
  return `Il y a ${years} ${years > 1 ? 'ans' : 'an'}`;
}

export function MasteryTableView({
  index,
  showArchived,
  onNavigateToNode,
}: MasteryTableViewProps) {
  const [now] = useState(() => new Date());
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [masteryFilter, setMasteryFilter] = useState<'all' | MasteryLevel>('all');
  const [sheetTarget, setSheetTarget] = useState<SheetModalTarget | null>(null);

  const cards = useLiveQuery(() => db.cards.toArray());
  const progressList = useLiveQuery(() => db.cardProgress.toArray());
  const sheets = useLiveQuery(() => db.studySheets.toArray());

  const allCards = cards ?? EMPTY_CARDS;
  const allSheets = sheets ?? EMPTY_SHEETS;

  const progressMap = useMemo(() => {
    const map = new Map<string, CardProgress>();
    for (const item of progressList ?? EMPTY_PROGRESS) {
      map.set(item.cardId, item);
    }
    return map;
  }, [progressList]);

  const annaleCounts = useMemo(
    () => countAnnalesByNode(allCards, index),
    [allCards, index],
  );

  const isVisible = useMemo(() => {
    return (nodeId: string): boolean => {
      if (showArchived) return true;
      const state = getNodeEffectiveState(index, nodeId);
      return !state.archived && !state.archivedInherited;
    };
  }, [index, showArchived]);

  const semesterOptions = useMemo(() => {
    const list: Array<{
      semester: HierarchyNode;
      subjects: HierarchyNode[];
    }> = [];

    for (const year of getChildren(index, null)) {
      if (!isVisible(year.id)) continue;
      for (const semester of getChildren(index, year.id)) {
        if (!isVisible(semester.id)) continue;
        const subjects = getChildren(index, semester.id).filter((subj) =>
          isVisible(subj.id),
        );
        list.push({ semester, subjects });
      }
    }

    return list;
  }, [index, isVisible]);

  const activeScopeFilter = useMemo(() => {
    if (scopeFilter === 'all') return 'all';
    const node = index.byId.get(scopeFilter);
    if (!node || !isVisible(node.id)) return 'all';
    return scopeFilter;
  }, [scopeFilter, index, isVisible]);

  const subjectGroups = useMemo(() => {
    const groups: SubjectGroup[] = [];

    for (const { semester, subjects } of semesterOptions) {
      if (
        activeScopeFilter !== 'all' &&
        activeScopeFilter !== semester.id &&
        !subjects.some((subj) => subj.id === activeScopeFilter)
      ) {
        continue;
      }

      for (const subject of subjects) {
        if (
          activeScopeFilter !== 'all' &&
          activeScopeFilter !== semester.id &&
          activeScopeFilter !== subject.id
        ) {
          continue;
        }

        const subjectState = getNodeEffectiveState(index, subject.id);
        const isSubjectArchived =
          subjectState.archived || subjectState.archivedInherited;

        const rows: TableRowItem[] = [];
        for (const chapter of getChildren(index, subject.id)) {
          if (!isVisible(chapter.id)) continue;

          const chapterState = getNodeEffectiveState(index, chapter.id);
          const chapterStats = computeNodeMastery(
            chapter,
            allCards,
            progressMap,
            index,
            annaleCounts,
          );
          if (masteryFilter === 'all' || chapterStats.level === masteryFilter) {
            rows.push({
              node: chapter,
              isSubchapter: false,
              chapterId: chapter.id,
              subchapterId: null,
              stats: chapterStats,
              isArchived:
                chapterState.archived || chapterState.archivedInherited,
              isPaused: chapterState.paused || chapterState.pausedInherited,
              hasSheet:
                findSheetForNode(allSheets, chapter.id, null) !== undefined,
            });
          }

          for (const sub of getChildren(index, chapter.id)) {
            if (!isVisible(sub.id)) continue;

            const subState = getNodeEffectiveState(index, sub.id);
            const subStats = computeNodeMastery(
              sub,
              allCards,
              progressMap,
              index,
              annaleCounts,
            );
            if (masteryFilter === 'all' || subStats.level === masteryFilter) {
              rows.push({
                node: sub,
                isSubchapter: true,
                chapterId: chapter.id,
                subchapterId: sub.id,
                stats: subStats,
                isArchived: subState.archived || subState.archivedInherited,
                isPaused: subState.paused || subState.pausedInherited,
                hasSheet:
                  findSheetForNode(allSheets, chapter.id, sub.id) !== undefined,
              });
            }
          }
        }

        if (rows.length > 0) {
          groups.push({
            subject,
            semesterName: semester.name,
            isSubjectArchived,
            rows,
          });
        }
      }
    }

    return groups;
  }, [
    semesterOptions,
    activeScopeFilter,
    index,
    isVisible,
    allCards,
    progressMap,
    annaleCounts,
    masteryFilter,
    allSheets,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400">
          <span>Périmètre</span>
          <select
            aria-label="Filtrer par semestre ou matière"
            value={activeScopeFilter}
            onChange={(event) => setScopeFilter(event.target.value)}
            className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          >
            <option value="all">Tout</option>
            {semesterOptions.map(({ semester, subjects }) => (
              <Fragment key={semester.id}>
                <option value={semester.id}>{semester.name}</option>
                {subjects.length > 0 && (
                  <optgroup label={semester.name}>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Fragment>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400">
          <span>Maîtrise</span>
          <select
            aria-label="Filtrer par niveau de maîtrise"
            value={masteryFilter === 'all' ? 'all' : String(masteryFilter)}
            onChange={(event) => {
              const val = event.target.value;
              setMasteryFilter(
                val === 'all' ? 'all' : (Number(val) as MasteryLevel),
              );
            }}
            className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          >
            <option value="all">Tous</option>
            {MASTERY_LEVELS.map((meta) => (
              <option key={meta.level} value={String(meta.level)}>
                {meta.level} — {meta.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {subjectGroups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-200 px-4 py-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          Aucun chapitre ou sous-chapitre ne correspond aux filtres sélectionnés.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/80 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/80 dark:text-neutral-400">
                <th scope="col" className="px-3.5 py-2.5">
                  Nom
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Maîtrise (0–4)
                </th>
                <th scope="col" className="whitespace-nowrap px-3 py-2.5">
                  Dernière révision
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Passages
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Réussite
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Annales
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Hors-Anki
                </th>
                <th scope="col" className="px-3.5 py-2.5 text-right">
                  Fiche
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {subjectGroups.map((group) => (
                <Fragment key={group.subject.id}>
                  <tr className="bg-neutral-50/60 dark:bg-neutral-900/40">
                    <th
                      colSpan={8}
                      scope="colgroup"
                      className="px-3.5 py-2 text-left text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2">
                          {group.subject.color && (
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: group.subject.color }}
                              aria-hidden="true"
                            />
                          )}
                          <span>{group.subject.name}</span>
                          {group.isSubjectArchived && (
                            <span className="inline-flex items-center gap-1 rounded bg-neutral-200/80 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              <Archive className="h-2.5 w-2.5" aria-hidden="true" />
                              Archivé
                            </span>
                          )}
                        </span>
                        <span className="font-normal text-neutral-500 dark:text-neutral-400">
                          {group.semesterName}
                        </span>
                      </div>
                    </th>
                  </tr>

                  {group.rows.map((row) => {
                    const tasks = row.node.offAnkiTasks ?? {
                      courseRead: false,
                      tdDone: false,
                      paperAnnalesDone: false,
                    };
                    const isDimmed = row.isArchived || row.isPaused;
                    const successText =
                      row.stats.successRate !== null
                        ? `${Math.round(row.stats.successRate * 100)} %`
                        : '—';

                    return (
                      <tr
                        key={row.node.id}
                        className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30"
                      >
                        <td
                          className={`px-3.5 py-2.5 ${
                            row.isSubchapter ? 'pl-8' : ''
                          } ${isDimmed ? 'opacity-60' : ''}`}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            {row.isSubchapter && (
                              <span
                                className="text-neutral-400 dark:text-neutral-500"
                                aria-hidden="true"
                              >
                                ↳
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onNavigateToNode(row.node.id)}
                              className="text-left text-sm font-medium text-neutral-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:rounded dark:text-neutral-100"
                            >
                              {row.node.name}
                            </button>
                            {row.isArchived && (
                              <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                                Archivé
                              </span>
                            )}
                            {row.isPaused && (
                              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                En pause
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <MasteryPicker
                            nodeId={row.node.id}
                            stats={row.stats}
                            size="sm"
                            onSelect={(level) =>
                              setManualMastery(row.node.id, level)
                            }
                          />
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                          {formatRelativeReviewDate(row.stats.lastReviewAt, now)}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-neutral-700 dark:text-neutral-300">
                          {row.stats.totalPasses}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-neutral-700 dark:text-neutral-300">
                          {successText}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.stats.annaleCount > 0 ? (
                            <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                              Tombé {row.stats.annaleCount}×
                            </span>
                          ) : (
                            <span className="text-neutral-400 dark:text-neutral-500">
                              —
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                              <input
                                type="checkbox"
                                aria-label={`Cours lu — ${row.node.name}`}
                                checked={tasks.courseRead}
                                onChange={(event) => {
                                  void setOffAnkiTasks(row.node.id, {
                                    courseRead: event.target.checked,
                                  });
                                }}
                                className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                              />
                              <span>Cours</span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                              <input
                                type="checkbox"
                                aria-label={`TD fait — ${row.node.name}`}
                                checked={tasks.tdDone}
                                onChange={(event) => {
                                  void setOffAnkiTasks(row.node.id, {
                                    tdDone: event.target.checked,
                                  });
                                }}
                                className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                              />
                              <span>TD</span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                              <input
                                type="checkbox"
                                aria-label={`Annales papier — ${row.node.name}`}
                                checked={tasks.paperAnnalesDone}
                                onChange={(event) => {
                                  void setOffAnkiTasks(row.node.id, {
                                    paperAnnalesDone: event.target.checked,
                                  });
                                }}
                                className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                              />
                              <span>Annales</span>
                            </label>
                          </div>
                        </td>

                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Fiche de synthèse — ${row.node.name}`}
                            data-has-sheet={row.hasSheet ? 'true' : 'false'}
                            onClick={() =>
                              setSheetTarget({
                                chapterId: row.chapterId,
                                subchapterId: row.subchapterId,
                                nodeName: row.node.name,
                              })
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                              row.hasSheet
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60'
                                : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                            }`}
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Fiche</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sheetTarget !== null && (
        <StudySheetModal
          open={true}
          chapterId={sheetTarget.chapterId}
          subchapterId={sheetTarget.subchapterId}
          nodeName={sheetTarget.nodeName}
          onClose={() => setSheetTarget(null)}
        />
      )}
    </div>
  );
}
