import { describe, expect, it } from 'vitest';
import type {
  AppSettings,
  Card,
  CardProgress,
  DailyActivity,
  HierarchyNode,
  StudySession,
} from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  buildActivityHeatmap,
  computeStreak,
  computeStudyTimeStats,
  formatDurationHuman,
  getSubjectsWithDueCards,
  getUpcomingExams,
  mergeTimeIntervals,
  startOfLocalWeek,
} from './dashboardStats';

function makeNode(
  overrides: Partial<HierarchyNode> & Pick<HierarchyNode, 'id' | 'type' | 'name'>,
): HierarchyNode {
  return {
    parentId: null,
    order: 0,
    seenInClass: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCard(
  overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>,
): Card {
  return {
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: 'Q',
    back: 'A',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeProgress(
  cardId: string,
  overrides: Partial<CardProgress> = {},
): CardProgress {
  return {
    cardId,
    due: '2026-05-10T00:00:00.000Z',
    stability: 4,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 4,
    reps: 1,
    lapses: 0,
    state: 2,
    last_review: '2026-05-06T10:00:00.000Z',
    isWeakPoint: false,
    totalAttempts: 1,
    correctAttempts: 1,
    ...overrides,
  };
}

const DEFAULT_SETTINGS: AppSettings = {
  id: 'settings',
  theme: 'system',
  fsrsRetention: 0.9,
  dailyNewCardLimit: 20,
  subjectNewCardLimits: {},
  defaultQcmGradingScale: {
    zeroErrors: 1,
    oneError: 0.5,
    twoErrors: 0.2,
    threeOrMore: 0,
  },
  lastBackupDate: null,
  cardsCreatedSinceBackup: 0,
  demoRootIds: [],
};

describe('startOfLocalWeek', () => {
  it('returns Monday 00:00 local time for mid-week and Sunday dates', () => {
    // Wednesday 2026-05-13 -> Monday 2026-05-11
    const wed = new Date(2026, 4, 13, 15, 45, 0);
    const mon = startOfLocalWeek(wed);
    expect(mon.getFullYear()).toBe(2026);
    expect(mon.getMonth()).toBe(4);
    expect(mon.getDate()).toBe(11);
    expect(mon.getHours()).toBe(0);
    expect(mon.getMinutes()).toBe(0);

    // Sunday 2026-05-17 -> Monday 2026-05-11
    const sun = new Date(2026, 4, 17, 23, 59, 0);
    const monFromSun = startOfLocalWeek(sun);
    expect(monFromSun.getDate()).toBe(11);
  });
});

describe('computeStreak', () => {
  const now = new Date(2026, 4, 13, 14, 0, 0); // 2026-05-13

  it('counts consecutive active days (cardsReviewed > 0 OR studySeconds > 0)', () => {
    const activities: DailyActivity[] = [
      { date: '2026-05-10', cardsReviewed: 0, studySeconds: 600 },
      { date: '2026-05-11', cardsReviewed: 10, studySeconds: 0 },
      { date: '2026-05-12', cardsReviewed: 5, studySeconds: 300 },
      { date: '2026-05-13', cardsReviewed: 1, studySeconds: 0 },
    ];
    expect(computeStreak(activities, now)).toEqual({
      currentStreak: 4,
      activeToday: true,
      longestStreak: 4,
    });
  });

  it('preserves currentStreak when yesterday was active but today is not yet active', () => {
    const activities: DailyActivity[] = [
      { date: '2026-05-01', cardsReviewed: 5, studySeconds: 0 },
      { date: '2026-05-02', cardsReviewed: 5, studySeconds: 0 },
      { date: '2026-05-03', cardsReviewed: 5, studySeconds: 0 },
      { date: '2026-05-04', cardsReviewed: 5, studySeconds: 0 },
      { date: '2026-05-11', cardsReviewed: 0, studySeconds: 300 },
      { date: '2026-05-12', cardsReviewed: 2, studySeconds: 0 },
      { date: '2026-05-13', cardsReviewed: 0, studySeconds: 0 },
    ];
    expect(computeStreak(activities, now)).toEqual({
      currentStreak: 2,
      activeToday: false,
      longestStreak: 4,
    });
  });

  it('returns 0 currentStreak when neither today nor yesterday was active', () => {
    const activities: DailyActivity[] = [
      { date: '2026-05-09', cardsReviewed: 10, studySeconds: 0 },
      { date: '2026-05-10', cardsReviewed: 10, studySeconds: 0 },
    ];
    expect(computeStreak(activities, now)).toEqual({
      currentStreak: 0,
      activeToday: false,
      longestStreak: 2,
    });
  });
});

describe('buildActivityHeatmap', () => {
  it('builds 12 Mon-Sun weeks with intensity levels 0..4 and today/future flags', () => {
    const now = new Date(2026, 4, 13, 12, 0, 0); // Wednesday 2026-05-13
    const activities: DailyActivity[] = [
      { date: '2026-05-13', cardsReviewed: 3, studySeconds: 180 }, // score 4 -> intensity 1
      { date: '2026-05-12', cardsReviewed: 10, studySeconds: 360 }, // score 12 -> intensity 2
      { date: '2026-05-11', cardsReviewed: 20, studySeconds: 900 }, // score 25 -> intensity 3
      { date: '2026-05-10', cardsReviewed: 35, studySeconds: 0 }, // score 35 -> intensity 4
    ];

    const heatmap = buildActivityHeatmap(activities, now, 12);
    expect(heatmap.weeks).toHaveLength(12);
    for (const week of heatmap.weeks) {
      expect(week).toHaveLength(7);
    }

    const lastWeek = heatmap.weeks[11];
    expect(lastWeek[0].date).toBe('2026-05-11'); // Mon
    expect(lastWeek[0].intensity).toBe(3);
    expect(lastWeek[1].date).toBe('2026-05-12'); // Tue
    expect(lastWeek[1].intensity).toBe(2);
    expect(lastWeek[2].date).toBe('2026-05-13'); // Wed (today)
    expect(lastWeek[2].isToday).toBe(true);
    expect(lastWeek[2].isFuture).toBe(false);
    expect(lastWeek[2].intensity).toBe(1);
    expect(lastWeek[3].date).toBe('2026-05-14'); // Thu (future)
    expect(lastWeek[3].isFuture).toBe(true);
    expect(lastWeek[3].isToday).toBe(false);
    expect(lastWeek[3].intensity).toBe(0);

    const prevWeek = heatmap.weeks[10];
    expect(prevWeek[6].date).toBe('2026-05-10'); // Sun
    expect(prevWeek[6].intensity).toBe(4);

    expect(heatmap.totalCards).toBe(68);
    expect(heatmap.totalSeconds).toBe(1440);
  });
});

describe('getUpcomingExams', () => {
  it('filters active semester/subject nodes with examDate >= today and sorts by daysRemaining', () => {
    const year = makeNode({ id: 'y1', type: 'year', name: 'L1' });
    const sem1 = makeNode({
      id: 'sem1',
      type: 'semester',
      name: 'S1',
      parentId: 'y1',
      examDate: '2026-05-20',
    });
    const semArch = makeNode({
      id: 'semArch',
      type: 'semester',
      name: 'S0',
      parentId: 'y1',
      archived: true,
      examDate: '2026-05-15',
    });
    const sub1 = makeNode({
      id: 'sub1',
      type: 'subject',
      name: 'Biochimie',
      parentId: 'sem1',
      examDate: '2026-05-13', // today -> 0 days
    });
    const subPast = makeNode({
      id: 'subPast',
      type: 'subject',
      name: 'Passé',
      parentId: 'sem1',
      examDate: '2026-05-12', // past -> excluded
    });
    const subUnderArch = makeNode({
      id: 'subUnderArch',
      type: 'subject',
      name: 'Sous archivé',
      parentId: 'semArch',
      examDate: '2026-05-16',
    });

    const index = buildNodeIndex([year, sem1, semArch, sub1, subPast, subUnderArch]);
    const now = new Date(2026, 4, 13, 18, 0, 0);

    const exams = getUpcomingExams(index, now);
    expect(exams.map((e) => ({ id: e.node.id, days: e.daysRemaining, parent: e.parentLabel }))).toEqual([
      { id: 'sub1', days: 0, parent: 'L1 › S1' },
      { id: 'sem1', days: 7, parent: 'L1' },
    ]);
  });
});

describe('mergeTimeIntervals & computeStudyTimeStats', () => {
  it('merges overlapping and adjacent intervals into integer seconds without double counting', () => {
    expect(
      mergeTimeIntervals([
        { startMs: 1_000_000, endMs: 2_500_000 }, // 1500s
        { startMs: 1_500_000, endMs: 2_500_000 }, // fully overlapped
        { startMs: 3_000_000, endMs: 2_900_000 }, // invalid reversed
        { startMs: 2_500_000, endMs: 2_800_000 }, // adjacent +300s
      ]),
    ).toBe(1800);
  });

  it('merges overlapping Pomodoro 25 min and review 25 min on same subject into 25 min (1500 s), never 50 min (3000 s)', () => {
    const bio = makeNode({ id: 'bio', type: 'subject', name: 'Biochimie', color: '#10b981' });
    const anat = makeNode({ id: 'anat', type: 'subject', name: 'Anatomie', color: '#3b82f6' });
    const index = buildNodeIndex([bio, anat]);
    const now = new Date(2026, 4, 13, 16, 0, 0); // Wed 2026-05-13

    const start = new Date(2026, 4, 13, 10, 0, 0).toISOString();
    const end = new Date(2026, 4, 13, 10, 25, 0).toISOString();
    const generalStart = new Date(2026, 4, 12, 14, 0, 0).toISOString();
    const generalEnd = new Date(2026, 4, 12, 14, 10, 0).toISOString();
    const prevWeekStart = new Date(2026, 4, 8, 10, 0, 0).toISOString();
    const prevWeekEnd = new Date(2026, 4, 8, 10, 30, 0).toISOString();

    const sessions: StudySession[] = [
      {
        id: 'pomo-bio',
        subjectId: 'bio',
        mode: 'pomodoro',
        durationSeconds: 1500,
        startedAt: start,
        endedAt: end,
      },
      {
        id: 'review-bio',
        subjectId: 'bio',
        mode: 'review',
        durationSeconds: 1500,
        cardsReviewed: 20,
        startedAt: start,
        endedAt: end,
      },
      // Overlapping global review during the same Pomodoro must also not double count
      {
        id: 'review-global-overlap',
        mode: 'review',
        durationSeconds: 1500,
        cardsReviewed: 15,
        startedAt: start,
        endedAt: end,
      },
      // Separate review without subjectId on Tuesday -> grouped under 'Général'
      {
        id: 'review-general',
        mode: 'review',
        durationSeconds: 600,
        cardsReviewed: 10,
        startedAt: generalStart,
        endedAt: generalEnd,
      },
      // Previous week session -> excluded from this week's bySubject
      {
        id: 'prev-week',
        subjectId: 'anat',
        mode: 'stopwatch',
        durationSeconds: 1800,
        startedAt: prevWeekStart,
        endedAt: prevWeekEnd,
      },
    ];

    const activities: DailyActivity[] = [
      { date: '2026-05-08', cardsReviewed: 0, studySeconds: 1800 },
      { date: '2026-05-12', cardsReviewed: 10, studySeconds: 600 },
      { date: '2026-05-13', cardsReviewed: 20, studySeconds: 1500 },
    ];

    const stats = computeStudyTimeStats(sessions, activities, index, now);
    expect(stats.todaySeconds).toBe(1500);
    expect(stats.weekSeconds).toBe(2100);
    expect(stats.bySubject).toEqual([
      { subjectId: 'bio', name: 'Biochimie', color: '#10b981', seconds: 1500 },
      { subjectId: null, name: 'Général', seconds: 600 },
    ]);
  });

  it('clamps paused stopwatch wall-clock span to durationSeconds and preserves review sessions done during the pause', () => {
    const bio = makeNode({ id: 'bio', type: 'subject', name: 'Biochimie', color: '#10b981' });
    const anat = makeNode({ id: 'anat', type: 'subject', name: 'Anatomie', color: '#3b82f6' });
    const index = buildNodeIndex([bio, anat]);
    const now = new Date(2026, 4, 13, 16, 0, 0);

    const sessions: StudySession[] = [
      // Chronomètre démarré à 10:00, en pause 50 min, repris et arrêté à 11:10 -> 20 min effectives
      {
        id: 'sw-paused',
        subjectId: 'bio',
        mode: 'stopwatch',
        durationSeconds: 1200,
        startedAt: new Date(2026, 4, 13, 10, 0, 0).toISOString(),
        endedAt: new Date(2026, 4, 13, 11, 10, 0).toISOString(),
      },
      // Session de révision faite pendant la pause (10:20 - 10:40)
      {
        id: 'rev-during-pause',
        subjectId: 'anat',
        mode: 'review',
        durationSeconds: 1200,
        cardsReviewed: 15,
        startedAt: new Date(2026, 4, 13, 10, 20, 0).toISOString(),
        endedAt: new Date(2026, 4, 13, 10, 40, 0).toISOString(),
      },
    ];

    const activities: DailyActivity[] = [
      { date: '2026-05-13', cardsReviewed: 15, studySeconds: 2400 },
    ];

    const stats = computeStudyTimeStats(sessions, activities, index, now);
    expect(stats.todaySeconds).toBe(2400);
    expect(stats.weekSeconds).toBe(2400);
    expect(stats.bySubject).toEqual([
      { subjectId: 'anat', name: 'Anatomie', color: '#3b82f6', seconds: 1200 },
      { subjectId: 'bio', name: 'Biochimie', color: '#10b981', seconds: 1200 },
    ]);
  });
});

describe('getSubjectsWithDueCards & formatDurationHuman', () => {
  it('lists active subjects with due or new cards sorted by totalCount descending', () => {
    const sub1 = makeNode({ id: 'sub1', type: 'subject', name: 'Biochimie', order: 1 });
    const sub2 = makeNode({ id: 'sub2', type: 'subject', name: 'Physique', order: 2 });
    const subArch = makeNode({ id: 'subArch', type: 'subject', name: 'Archivé', order: 3, archived: true });

    const ch1 = makeNode({ id: 'ch1', type: 'chapter', name: 'Ch1', parentId: 'sub1' });
    const ch2 = makeNode({ id: 'ch2', type: 'chapter', name: 'Ch2', parentId: 'sub2' });
    const chArch = makeNode({ id: 'chArch', type: 'chapter', name: 'ChA', parentId: 'subArch' });

    const index = buildNodeIndex([sub1, sub2, subArch, ch1, ch2, chArch]);
    const now = new Date('2026-05-13T10:00:00.000Z');

    const cards = [
      makeCard({ id: 'c1', chapterId: 'ch1' }),
      makeCard({ id: 'c2', chapterId: 'ch2' }),
      makeCard({ id: 'c3', chapterId: 'ch2' }),
      makeCard({ id: 'c4', chapterId: 'chArch' }),
    ];

    const progressMap = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { due: '2026-05-13T08:00:00.000Z' })],
      ['c2', makeProgress('c2', { due: '2026-05-13T08:00:00.000Z' })],
    ]);

    const summaries = getSubjectsWithDueCards({
      cards,
      progressMap,
      index,
      settings: DEFAULT_SETTINGS,
      now,
    });

    expect(summaries.map((s) => ({ id: s.subject.id, due: s.dueCount, newC: s.newCount, total: s.totalCount }))).toEqual([
      { id: 'sub2', due: 1, newC: 1, total: 2 },
      { id: 'sub1', due: 1, newC: 0, total: 1 },
    ]);
  });

  it('formats durations into concise human French labels', () => {
    expect(formatDurationHuman(0)).toBe('0 min');
    expect(formatDurationHuman(40)).toBe('< 1 min');
    expect(formatDurationHuman(1500)).toBe('25 min');
    expect(formatDurationHuman(5100)).toBe('1 h 25');
    expect(formatDurationHuman(3600)).toBe('1 h');
    expect(formatDurationHuman(3660)).toBe('1 h 01');
  });
});
