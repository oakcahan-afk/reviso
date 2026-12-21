import { newId, nowIso } from '../lib/ids';
import type { Question } from '../types';
import { db } from './database';

export class QuestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuestionError';
  }
}

/**
 * Crée une question dans le carnet après validation de la matière et du texte.
 */
export async function createQuestion(input: {
  subjectId: string;
  chapterId?: string;
  cardId?: string;
  text: string;
}): Promise<Question> {
  const trimmedText = input.text.trim();
  if (trimmedText.length === 0) {
    throw new QuestionError('Le texte de la question ne peut pas être vide.');
  }

  return db.transaction('rw', [db.hierarchyNodes, db.questions], async () => {
    const subject = await db.hierarchyNodes.get(input.subjectId);
    if (!subject || subject.type !== 'subject') {
      throw new QuestionError('Matière introuvable.');
    }

    if (input.chapterId !== undefined) {
      const chapter = await db.hierarchyNodes.get(input.chapterId);
      if (!chapter || chapter.type !== 'chapter') {
        throw new QuestionError('Chapitre introuvable.');
      }
    }

    const question: Question = {
      id: newId(),
      subjectId: input.subjectId,
      text: trimmedText,
      resolved: false,
      createdAt: nowIso(),
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
      ...(input.cardId !== undefined ? { cardId: input.cardId } : {}),
    };

    await db.questions.add(question);
    return question;
  });
}

/**
 * Met à jour une question (texte, réponse, statut résolu) et gère `resolvedAt`.
 */
export async function updateQuestion(
  id: string,
  patch: { text?: string; answer?: string; resolved?: boolean },
): Promise<Question> {
  return db.transaction('rw', db.questions, async () => {
    const existing = await db.questions.get(id);
    if (!existing) {
      throw new QuestionError('Question introuvable.');
    }

    const next: Question = { ...existing };

    if (patch.text !== undefined) {
      const trimmedText = patch.text.trim();
      if (trimmedText.length === 0) {
        throw new QuestionError(
          'Le texte de la question ne peut pas être vide.',
        );
      }
      next.text = trimmedText;
    }

    if (patch.answer !== undefined) {
      const trimmedAnswer = patch.answer.trim();
      if (trimmedAnswer.length === 0) {
        delete next.answer;
      } else {
        next.answer = trimmedAnswer;
      }
    }

    if (patch.resolved !== undefined) {
      next.resolved = patch.resolved;
      if (patch.resolved) {
        next.resolvedAt =
          existing.resolved && existing.resolvedAt
            ? existing.resolvedAt
            : nowIso();
      } else {
        delete next.resolvedAt;
      }
    }

    await db.questions.put(next);
    return next;
  });
}

/**
 * Supprime une question du carnet.
 */
export async function deleteQuestion(id: string): Promise<void> {
  await db.transaction('rw', db.questions, async () => {
    const existing = await db.questions.get(id);
    if (!existing) {
      throw new QuestionError('Question introuvable.');
    }
    await db.questions.delete(id);
  });
}
