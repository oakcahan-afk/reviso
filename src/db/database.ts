import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Card,
  CardProgress,
  DailyActivity,
  HierarchyNode,
  InstalledDeck,
  MediaItem,
  Question,
  StudySession,
  StudySheet,
} from '../types';

export class RevisoDB extends Dexie {
  hierarchyNodes!: Table<HierarchyNode, string>;
  cards!: Table<Card, string>;
  media!: Table<MediaItem, string>;
  cardProgress!: Table<CardProgress, string>;
  studySheets!: Table<StudySheet, string>;
  questions!: Table<Question, string>;
  studySessions!: Table<StudySession, string>;
  dailyActivity!: Table<DailyActivity, string>;
  installedDecks!: Table<InstalledDeck, string>;
  appSettings!: Table<AppSettings, string>;

  constructor() {
    super('reviso');
    this.version(1).stores({
      hierarchyNodes: 'id, parentId, type',
      cards: 'id, chapterId, subchapterId, type, *tags, sourceDeckId',
      media: 'id',
      cardProgress: 'cardId, due, state',
      studySheets: 'id, chapterId, subchapterId',
      questions: 'id, subjectId, chapterId, cardId, createdAt',
      studySessions: 'id, subjectId, startedAt',
      dailyActivity: 'date',
      installedDecks: 'deckId',
      appSettings: 'id',
    });

    this.on('versionchange', () => {
      this.close();
      window.dispatchEvent(new Event('reviso:db-outdated'));
      return false;
    });
  }
}

export const db = new RevisoDB();
