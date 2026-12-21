export interface StudySessionConfig {
  mode: 'daily' | 'targeted' | 'guided';
  title: string;
  cardIds: string[];
  updateFsrs: boolean;
  subjectId?: string;
  returnTo?: string;
}

export interface ExamSessionConfig {
  title: string;
  cardIds: string[];
  durationMinutes: number | null;
  hideHint: boolean;
  subjectId?: string;
  returnTo?: string;
}
