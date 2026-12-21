import type {
  AppSettings,
  Card,
  CardProgress,
  DailyActivity,
  HierarchyNode,
  StudySession,
} from '../types';
import { startOfLocalDay, toLocalDateKey } from './fsrs';
import {
  getAncestors,
  getNodeEffectiveState,
  type NodeIndex,
} from './hierarchy';
import { buildDailyQueue } from './sessionQueue';

export interface StreakStats {
  currentStreak: number;
  activeToday: boolean;
  longestStreak: number;
}

export interface HeatmapDay {
  date: string;
  cardsReviewed: number;
  studySeconds: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface ActivityHeatmap {
  weeks: HeatmapDay[][];
  totalCards: number;
  totalSeconds: number;
}

export interface UpcomingExam {
  node: HierarchyNode;
  parentLabel: string | null;
  examDate: string;
  daysRemaining: number;
}

export interface SubjectTimeStat {
  subjectId: string | null;
  name: string;
  color?: string;
  seconds: number;
}

export interface StudyTimeStats {
  todaySeconds: number;
  weekSeconds: number;
  bySubject: SubjectTimeStat[];
}

export interface SubjectDueSummary {
  subject: HierarchyNode;
  dueCount: number;
  newCount: number;
  totalCount: number;
  cardIds: string[];
}

interface TimeInterval {
  startMs: number;
  endMs: number;
}

const MS_PER_DAY = 86_400_000;
const DATE_PREFIX_REGEX = /^(\d{4})-(\d{2})-(\d{2})/;

function shiftLocalDays(date: Date, deltaDays: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + deltaDays,
    0,
    0,
    0,
    0,
  );
}

function parseDateKeyToUtcDayNumber(dateKey: string): number | null {
  const match = DATE_PREFIX_REGEX.exec(dateKey);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }

  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function computeHeatmapIntensity(
  cardsReviewed: number,
  studySeconds: number,
): 0 | 1 | 2 | 3 | 4 {
  const score = cardsReviewed + Math.floor(studySeconds / 180);
  if (score <= 0) return 0;
  if (score <= 5) return 1;
  if (score <= 15) return 2;
  if (score <= 30) return 3;
  return 4;
}

function mergeDisjointIntervals(
  intervals: ReadonlyArray<TimeInterval>,
): TimeInterval[] {
  const valid = intervals
    .filter(
      (item) =>
        Number.isFinite(item.startMs) &&
        Number.isFinite(item.endMs) &&
        item.endMs > item.startMs,
    )
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (valid.length === 0) return [];

  const merged: TimeInterval[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i += 1) {
    const current = merged[merged.length - 1];
    const next = valid[i];
    if (next.startMs <= current.endMs) {
      current.endMs = Math.max(current.endMs, next.endMs);
    } else {
      merged.push({ ...next });
    }
  }

  return merged;
}

function subtractIntervals(
  interval: TimeInterval,
  blockers: ReadonlyArray<TimeInterval>,
): TimeInterval[] {
  let cursor = interval.startMs;
  const remaining: TimeInterval[] = [];

  for (const blocker of blockers) {
    if (blocker.endMs <= cursor) continue;
    if (blocker.startMs >= interval.endMs) break;
    if (blocker.startMs > cursor) {
      remaining.push({ startMs: cursor, endMs: blocker.startMs });
    }
    cursor = Math.max(cursor, blocker.endMs);
    if (cursor >= interval.endMs) break;
  }

  if (cursor < interval.endMs) {
    remaining.push({ startMs: cursor, endMs: interval.endMs });
  }

  return remaining;
}

function sessionToInterval(session: StudySession): TimeInterval | null {
  const endMs = new Date(session.endedAt).getTime();
  if (Number.isNaN(endMs)) return null;
  if (!Number.isFinite(session.durationSeconds) || session.durationSeconds <= 0) {
    return null;
  }

  const durationMs = session.durationSeconds * 1000;
  let startMs = new Date(session.startedAt).getTime();
  if (Number.isNaN(startMs) || startMs >= endMs || endMs - startMs > durationMs) {
    startMs = endMs - durationMs;
  }

  return endMs > startMs ? { startMs, endMs } : null;
}

/**
 * Retourne le lundi à 00:00 (heure locale) de la semaine contenant `date`.
 */
export function startOfLocalWeek(date: Date): Date {
  const offsetFromMonday = (date.getDay() + 6) % 7;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - offsetFromMonday,
    0,
    0,
    0,
    0,
  );
}

/**
 * Calcule le streak courant (en préservant la série si la journée d'aujourd'hui
 * n'est pas encore commencée mais qu'hier était actif) et le record historique.
 */
export function computeStreak(
  activities: DailyActivity[],
  now: Date,
): StreakStats {
  const activeDates = new Set<string>();
  for (const activity of activities) {
    if (activity.cardsReviewed > 0 || activity.studySeconds > 0) {
      activeDates.add(activity.date);
    }
  }

  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDateKey(todayStart);
  const yesterdayStart = shiftLocalDays(todayStart, -1);
  const yesterdayKey = toLocalDateKey(yesterdayStart);

  const activeToday = activeDates.has(todayKey);

  let currentStreak = 0;
  let cursor = activeToday
    ? todayStart
    : activeDates.has(yesterdayKey)
      ? yesterdayStart
      : null;

  while (cursor !== null && activeDates.has(toLocalDateKey(cursor))) {
    currentStreak += 1;
    cursor = shiftLocalDays(cursor, -1);
  }

  const dayNumbers = Array.from(activeDates)
    .map(parseDateKeyToUtcDayNumber)
    .filter((num): num is number => num !== null)
    .sort((a, b) => a - b);

  let longestStreak = 0;
  let run = 0;
  let prevDay: number | null = null;

  for (const dayNum of dayNumbers) {
    if (prevDay !== null && dayNum === prevDay + 1) {
      run += 1;
    } else if (prevDay !== dayNum) {
      run = 1;
    }
    if (run > longestStreak) {
      longestStreak = run;
    }
    prevDay = dayNum;
  }

  return { currentStreak, activeToday, longestStreak };
}

/**
 * Construit la grille heatmap d'activité sur `weeks` semaines (Lundi -> Dimanche).
 */
export function buildActivityHeatmap(
  activities: DailyActivity[],
  now: Date,
  weeks = 12,
): ActivityHeatmap {
  if (weeks <= 0) {
    return { weeks: [], totalCards: 0, totalSeconds: 0 };
  }

  const activityByDate = new Map<string, DailyActivity>();
  for (const activity of activities) {
    activityByDate.set(activity.date, activity);
  }

  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDateKey(todayStart);
  const todayMs = todayStart.getTime();
  const currentMonday = startOfLocalWeek(now);
  const firstMonday = shiftLocalDays(currentMonday, -(weeks - 1) * 7);

  const grid: HeatmapDay[][] = [];
  let totalCards = 0;
  let totalSeconds = 0;

  for (let w = 0; w < weeks; w += 1) {
    const weekDays: HeatmapDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const dayDate = shiftLocalDays(firstMonday, w * 7 + d);
      const dateKey = toLocalDateKey(dayDate);
      const isToday = dateKey === todayKey;
      const isFuture = dayDate.getTime() > todayMs;

      const entry = !isFuture ? activityByDate.get(dateKey) : undefined;
      const cardsReviewed = entry?.cardsReviewed ?? 0;
      const studySeconds = entry?.studySeconds ?? 0;
      const intensity = isFuture
        ? 0
        : computeHeatmapIntensity(cardsReviewed, studySeconds);

      if (!isFuture) {
        totalCards += cardsReviewed;
        totalSeconds += studySeconds;
      }

      weekDays.push({
        date: dateKey,
        cardsReviewed,
        studySeconds,
        intensity,
        isToday,
        isFuture,
      });
    }
    grid.push(weekDays);
  }

  return {
    weeks: grid,
    totalCards,
    totalSeconds,
  };
}

/**
 * Liste les examens à venir (`daysRemaining >= 0`) sur les semestres et matières non archivés.
 */
export function getUpcomingExams(
  index: NodeIndex,
  now: Date,
): UpcomingExam[] {
  const todayStart = startOfLocalDay(now);
  const todayDayNum = Math.floor(
    Date.UTC(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate(),
    ) / MS_PER_DAY,
  );

  const upcoming: UpcomingExam[] = [];

  for (const node of index.byId.values()) {
    if (node.type !== 'semester' && node.type !== 'subject') continue;
    if (!node.examDate) continue;

    const state = getNodeEffectiveState(index, node.id);
    if (state.archived || state.archivedInherited) continue;

    const examDayNum = parseDateKeyToUtcDayNumber(node.examDate);
    if (examDayNum === null) continue;

    const daysRemaining = examDayNum - todayDayNum;
    if (daysRemaining < 0) continue;

    const ancestors = getAncestors(index, node.id);
    const parentLabel =
      ancestors.length > 0 ? ancestors.map((a) => a.name).join(' › ') : null;

    upcoming.push({
      node,
      parentLabel,
      examDate: node.examDate.slice(0, 10),
      daysRemaining,
    });
  }

  upcoming.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) {
      return a.daysRemaining - b.daysRemaining;
    }
    return a.node.name.localeCompare(b.node.name, 'fr');
  });

  return upcoming;
}

/**
 * Fusionne des intervalles `[startMs, endMs]` qui se chevauchent ou se touchent
 * et retourne la durée totale en secondes (sans double comptage).
 */
export function mergeTimeIntervals(
  intervals: Array<{ startMs: number; endMs: number }>,
): number {
  const merged = mergeDisjointIntervals(intervals);
  let totalMs = 0;
  for (const interval of merged) {
    totalMs += interval.endMs - interval.startMs;
  }
  return Math.round(totalMs / 1000);
}

/**
 * Calcule le temps travaillé aujourd'hui, cette semaine, et la répartition par matière
 * de la semaine en cours en fusionnant les intervalles pour éviter tout double comptage.
 */
export function computeStudyTimeStats(
  sessions: StudySession[],
  activities: DailyActivity[],
  index: NodeIndex,
  now: Date,
): StudyTimeStats {
  const todayKey = toLocalDateKey(now);
  const mondayKey = toLocalDateKey(startOfLocalWeek(now));

  let todaySeconds = 0;
  let weekSeconds = 0;

  for (const activity of activities) {
    if (activity.date === todayKey) {
      todaySeconds += activity.studySeconds;
    }
    if (activity.date >= mondayKey && activity.date <= todayKey) {
      weekSeconds += activity.studySeconds;
    }
  }

  const weeklyTimerEntries: Array<{
    subjectKey: string | null;
    interval: TimeInterval;
  }> = [];
  const weeklyReviewEntries: Array<{
    subjectKey: string | null;
    interval: TimeInterval;
  }> = [];

  for (const session of sessions) {
    const interval = sessionToInterval(session);
    if (!interval) continue;

    const endedKey = toLocalDateKey(new Date(interval.endMs));
    if (endedKey < mondayKey || endedKey > todayKey) continue;

    const subjectKey = session.subjectId || null;
    if (session.mode === 'stopwatch' || session.mode === 'pomodoro') {
      weeklyTimerEntries.push({ subjectKey, interval });
    } else {
      weeklyReviewEntries.push({ subjectKey, interval });
    }
  }

  // Les sessions Chronomètre/Pomodoro priment sur les sessions review qui les chevauchent
  // (y compris si la review était globale sans subjectId).
  const mergedTimerBlockers = mergeDisjointIntervals(
    weeklyTimerEntries.map((entry) => entry.interval),
  );

  const intervalsBySubject = new Map<string | null, TimeInterval[]>();
  const addInterval = (subjectKey: string | null, interval: TimeInterval) => {
    const bucket = intervalsBySubject.get(subjectKey);
    if (bucket) {
      bucket.push(interval);
    } else {
      intervalsBySubject.set(subjectKey, [interval]);
    }
  };

  for (const entry of weeklyTimerEntries) {
    addInterval(entry.subjectKey, entry.interval);
  }

  for (const entry of weeklyReviewEntries) {
    const nonOverlapping = subtractIntervals(entry.interval, mergedTimerBlockers);
    for (const part of nonOverlapping) {
      addInterval(entry.subjectKey, part);
    }
  }

  const bySubject: SubjectTimeStat[] = [];
  for (const [subjectId, intervals] of intervalsBySubject.entries()) {
    const seconds = mergeTimeIntervals(intervals);
    if (seconds <= 0) continue;

    if (subjectId === null) {
      bySubject.push({
        subjectId: null,
        name: 'Général',
        seconds,
      });
      continue;
    }

    const node = index.byId.get(subjectId);
    bySubject.push({
      subjectId,
      name: node?.name ?? 'Matière supprimée',
      color: node?.color,
      seconds,
    });
  }

  bySubject.sort((a, b) => {
    if (b.seconds !== a.seconds) return b.seconds - a.seconds;
    return a.name.localeCompare(b.name, 'fr');
  });

  return {
    todaySeconds,
    weekSeconds,
    bySubject,
  };
}

/**
 * Liste les matières actives ayant au moins une carte due ou nouvelle disponible aujourd'hui.
 */
export function getSubjectsWithDueCards(params: {
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  index: NodeIndex;
  settings: AppSettings;
  now: Date;
}): SubjectDueSummary[] {
  const { cards, progressMap, index, settings, now } = params;
  const summaries: SubjectDueSummary[] = [];

  for (const node of index.byId.values()) {
    if (node.type !== 'subject') continue;
    const state = getNodeEffectiveState(index, node.id);
    if (state.archived || state.archivedInherited) continue;

    const daily = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: node.id,
      now,
    });

    if (daily.queue.length === 0) continue;

    summaries.push({
      subject: node,
      dueCount: daily.dueCards.length,
      newCount: daily.newCards.length,
      totalCount: daily.queue.length,
      cardIds: daily.queue.map((c) => c.id),
    });
  }

  summaries.sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount;
    return a.subject.name.localeCompare(b.subject.name, 'fr');
  });

  return summaries;
}

/**
 * Formate une durée en secondes en libellé français lisible (`0 min`, `< 1 min`, `25 min`, `1 h 25`).
 */
export function formatDurationHuman(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0 min';
  }
  if (seconds < 60) {
    return '< 1 min';
  }

  const totalMinutes = Math.floor(seconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours} h` : `${hours} h ${String(mins).padStart(2, '0')}`;
}
