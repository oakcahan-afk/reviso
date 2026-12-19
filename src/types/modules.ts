export interface StudySheet {
  id: string;
  chapterId: string;
  subchapterId?: string | null;
  title: string;
  contentMarkdown: string;
  mediaIds: string[];
  updatedAt: string;
}

export interface Question {
  id: string;
  subjectId: string;
  chapterId?: string;
  cardId?: string;
  text: string;
  answer?: string;
  resolved: boolean;
  createdAt: string;
  resolvedAt?: string;
}

export interface StudySession {
  id: string;
  subjectId?: string;
  mode: 'stopwatch' | 'pomodoro' | 'review';
  durationSeconds: number;
  cardsReviewed?: number;
  startedAt: string;
  endedAt: string;
}

export interface DailyActivity {
  date: string; // 'YYYY-MM-DD'
  cardsReviewed: number;
  studySeconds: number;
}

export interface InstalledDeck {
  deckId: string;
  version: string;
  installedAt: string;
}
