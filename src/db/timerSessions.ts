import { toLocalDateKey } from '../engine/fsrs';
import { newId } from '../lib/ids';
import type { StudySession } from '../types';
import { db } from './database';

/**
 * Enregistre une session Chronomètre ou Pomodoro (>= 5 s) dans `studySessions`
 * et cumule la durée dans `dailyActivity.studySeconds` pour la date locale de fin.
 */
export async function recordTimerSession(params: {
  subjectId?: string;
  mode: 'stopwatch' | 'pomodoro';
  durationSeconds: number;
  startedAt: string;
  endedAt: string;
}): Promise<StudySession | null> {
  const { subjectId, mode, durationSeconds, startedAt, endedAt } = params;

  if (!Number.isFinite(durationSeconds) || durationSeconds < 5) {
    return null;
  }

  const normalizedDuration = Math.round(durationSeconds);
  const endedDate = new Date(endedAt);
  const dateKey = toLocalDateKey(
    Number.isNaN(endedDate.getTime()) ? new Date() : endedDate,
  );

  return db.transaction('rw', [db.studySessions, db.dailyActivity], async () => {
    const session: StudySession = {
      id: newId(),
      mode,
      durationSeconds: normalizedDuration,
      startedAt,
      endedAt,
      ...(subjectId !== undefined && subjectId.length > 0
        ? { subjectId }
        : {}),
    };

    await db.studySessions.add(session);

    const existingActivity = await db.dailyActivity.get(dateKey);
    await db.dailyActivity.put({
      date: dateKey,
      cardsReviewed: existingActivity?.cardsReviewed ?? 0,
      studySeconds: (existingActivity?.studySeconds ?? 0) + normalizedDuration,
    });

    return session;
  });
}
