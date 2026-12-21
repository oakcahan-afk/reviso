import { toLocalDateKey } from '../engine/fsrs';
import type { MediaItem } from '../types';
import { createCard } from './cards';
import { db } from './database';
import {
  HierarchyError,
  createNode,
  setManualMastery,
  setOffAnkiTasks,
} from './hierarchy';
import {
  QuestionError,
  createQuestion,
  deleteQuestion,
  updateQuestion,
} from './questions';
import { logReviewSession } from './reviews';
import {
  StudySheetError,
  deleteStudySheet,
  findSheetForNode,
  upsertStudySheet,
} from './studySheets';
import { recordTimerSession } from './timerSessions';

async function seedHierarchy() {
  const year = await createNode(null, 'L2');
  const semester = await createNode(year.id, 'S3');
  const subject = await createNode(semester.id, 'Chimie organique');
  const chapter = await createNode(subject.id, 'Stéréochimie');
  const subchapter = await createNode(chapter.id, 'Énantiomères');
  const otherChapter = await createNode(subject.id, 'Cinétique');
  return { year, semester, subject, chapter, subchapter, otherChapter };
}

function makeMedia(id: string): MediaItem {
  return {
    id,
    dataUrl: `data:image/png;base64,${id}`,
    mimeType: 'image/png',
    size: 128,
  };
}

describe('setManualMastery et setOffAnkiTasks (hierarchy.ts)', () => {
  test('applique et réinitialise manualMastery sur chapitre/sous-chapitre, refuse sur matière', async () => {
    const { subject, chapter, subchapter } = await seedHierarchy();

    await setManualMastery(chapter.id, 3);
    expect((await db.hierarchyNodes.get(chapter.id))?.manualMastery).toBe(3);

    await setManualMastery(subchapter.id, 0);
    expect((await db.hierarchyNodes.get(subchapter.id))?.manualMastery).toBe(0);

    await setManualMastery(chapter.id, null);
    const cleared = await db.hierarchyNodes.get(chapter.id);
    expect(cleared?.manualMastery).toBeUndefined();

    await expect(setManualMastery(subject.id, 2)).rejects.toThrow(
      HierarchyError,
    );
    await expect(setManualMastery('unknown-id', 2)).rejects.toThrow(
      HierarchyError,
    );
  });

  test('fusionne partiellement offAnkiTasks avec lastUpdated et refuse sur matière', async () => {
    const { subject, chapter, subchapter } = await seedHierarchy();

    await setOffAnkiTasks(chapter.id, { courseRead: true });
    const afterFirst = await db.hierarchyNodes.get(chapter.id);
    expect(afterFirst?.offAnkiTasks).toMatchObject({
      courseRead: true,
      tdDone: false,
      paperAnnalesDone: false,
    });
    expect(typeof afterFirst?.offAnkiTasks?.lastUpdated).toBe('string');

    await setOffAnkiTasks(chapter.id, { tdDone: true, paperAnnalesDone: true });
    const afterSecond = await db.hierarchyNodes.get(chapter.id);
    expect(afterSecond?.offAnkiTasks).toMatchObject({
      courseRead: true,
      tdDone: true,
      paperAnnalesDone: true,
    });

    await setOffAnkiTasks(subchapter.id, { paperAnnalesDone: true });
    expect((await db.hierarchyNodes.get(subchapter.id))?.offAnkiTasks).toMatchObject({
      courseRead: false,
      tdDone: false,
      paperAnnalesDone: true,
    });

    await expect(
      setOffAnkiTasks(subject.id, { courseRead: true }),
    ).rejects.toThrow(HierarchyError);
  });
});

describe('studySheets repository', () => {
  test('valide le placement, le contenu non vide, réutilise la fiche existante sans id et nettoie les médias orphelins', async () => {
    const { subject, chapter, subchapter, otherChapter } = await seedHierarchy();

    await expect(
      upsertStudySheet({
        chapterId: subject.id,
        title: 'Invalide',
        contentMarkdown: 'Texte',
        existingMediaIds: [],
      }),
    ).rejects.toThrow(StudySheetError);

    await expect(
      upsertStudySheet({
        chapterId: chapter.id,
        subchapterId: chapter.id,
        title: 'Sous-chapitre invalide',
        contentMarkdown: 'Texte',
        existingMediaIds: [],
      }),
    ).rejects.toThrow(StudySheetError);

    await expect(
      upsertStudySheet({
        chapterId: chapter.id,
        title: 'Vide',
        contentMarkdown: '   \n  ',
        existingMediaIds: [],
      }),
    ).rejects.toThrow(StudySheetError);

    // Crée une carte référençant m-shared
    const sharedMedia = makeMedia('m-shared');
    await createCard({
      chapterId: otherChapter.id,
      type: 'flashcard',
      tags: [],
      front: 'Question image',
      back: 'Réponse',
      frontMediaIds: [sharedMedia.id],
      newMedia: [sharedMedia],
    });

    // Crée une fiche avec titre vide (repli sur nom du chapitre), média dédié et média partagé
    const sheetOnlyMedia = makeMedia('m-sheet-only');
    const created = await upsertStudySheet({
      chapterId: chapter.id,
      title: '   ',
      contentMarkdown: '# Règles CIP',
      existingMediaIds: [sharedMedia.id, sharedMedia.id],
      newMedia: [sheetOnlyMedia],
    });

    expect(created.title).toBe('Stéréochimie');
    expect(created.subchapterId).toBeNull();
    expect(created.mediaIds).toEqual([sharedMedia.id, sheetOnlyMedia.id]);
    expect(await db.media.get(sheetOnlyMedia.id)).toBeDefined();

    // Mise à jour sans id : doit réutiliser la fiche existante du chapitre et supprimer m-sheet-only mais garder m-shared
    const updated = await upsertStudySheet({
      chapterId: chapter.id,
      title: 'Fiche Stéréochimie',
      contentMarkdown: '# Règles CIP v2',
      existingMediaIds: [sharedMedia.id],
    });

    expect(updated.id).toBe(created.id);
    expect(await db.studySheets.count()).toBe(1);
    expect(await db.media.get(sheetOnlyMedia.id)).toBeUndefined();
    expect(await db.media.get(sharedMedia.id)).toBeDefined();

    // Fiche distincte pour le sous-chapitre (accepte contenu vide si au moins 1 média)
    const subMedia = makeMedia('m-sub-only');
    const subSheet = await upsertStudySheet({
      chapterId: chapter.id,
      subchapterId: subchapter.id,
      title: 'Schéma énantiomères',
      contentMarkdown: '   ',
      existingMediaIds: [],
      newMedia: [subMedia],
    });

    const allSheets = await db.studySheets.toArray();
    expect(findSheetForNode(allSheets, chapter.id)?.id).toBe(created.id);
    expect(findSheetForNode(allSheets, chapter.id, subchapter.id)?.id).toBe(
      subSheet.id,
    );

    // Suppression de la fiche principale : conserve m-shared (référencé par la carte)
    await deleteStudySheet(created.id);
    expect(await db.studySheets.get(created.id)).toBeUndefined();
    expect(await db.media.get(sharedMedia.id)).toBeDefined();

    // Suppression de la fiche sous-chapitre : supprime m-sub-only devenu orphelin
    await deleteStudySheet(subSheet.id);
    expect(await db.studySheets.get(subSheet.id)).toBeUndefined();
    expect(await db.media.get(subMedia.id)).toBeUndefined();
  });
});

describe('questions repository', () => {
  test('CRUD complet avec validation subjectId, texte et gestion de resolvedAt', async () => {
    const { subject, chapter } = await seedHierarchy();

    await expect(
      createQuestion({
        subjectId: chapter.id,
        text: 'Pas une matière',
      }),
    ).rejects.toThrow(QuestionError);

    await expect(
      createQuestion({
        subjectId: subject.id,
        text: '   ',
      }),
    ).rejects.toThrow(QuestionError);

    const q = await createQuestion({
      subjectId: subject.id,
      chapterId: chapter.id,
      text: '  Pourquoi SN2 inverse la configuration ? ',
    });
    expect(q).toMatchObject({
      subjectId: subject.id,
      chapterId: chapter.id,
      text: 'Pourquoi SN2 inverse la configuration ?',
      resolved: false,
    });
    expect(q.resolvedAt).toBeUndefined();

    const resolvedQ = await updateQuestion(q.id, {
      answer: 'Attaque dorsale à 180°.',
      resolved: true,
    });
    expect(resolvedQ.resolved).toBe(true);
    expect(resolvedQ.answer).toBe('Attaque dorsale à 180°.');
    expect(typeof resolvedQ.resolvedAt).toBe('string');

    const reopenedQ = await updateQuestion(q.id, { resolved: false });
    expect(reopenedQ.resolved).toBe(false);
    expect(reopenedQ.resolvedAt).toBeUndefined();

    await deleteQuestion(q.id);
    expect(await db.questions.get(q.id)).toBeUndefined();
    await expect(deleteQuestion(q.id)).rejects.toThrow(QuestionError);
  });
});

describe('timerSessions & logReviewSession dailyStudySeconds', () => {
  test('recordTimerSession ignore < 5 s, enregistre studySessions et incrémente dailyActivity.studySeconds du jour local', async () => {
    const { subject } = await seedHierarchy();
    const started = new Date(2026, 4, 20, 14, 0, 0, 0);
    const endedShort = new Date(2026, 4, 20, 14, 0, 4, 0);

    const ignored = await recordTimerSession({
      subjectId: subject.id,
      mode: 'stopwatch',
      durationSeconds: 4,
      startedAt: started.toISOString(),
      endedAt: endedShort.toISOString(),
    });
    expect(ignored).toBeNull();
    expect(await db.studySessions.count()).toBe(0);

    const ended = new Date(2026, 4, 20, 14, 25, 0, 0);
    const dateKey = toLocalDateKey(ended);
    const saved = await recordTimerSession({
      subjectId: subject.id,
      mode: 'pomodoro',
      durationSeconds: 1500,
      startedAt: started.toISOString(),
      endedAt: ended.toISOString(),
    });

    expect(saved).not.toBeNull();
    expect(saved).toMatchObject({
      subjectId: subject.id,
      mode: 'pomodoro',
      durationSeconds: 1500,
    });
    expect(await db.dailyActivity.get(dateKey)).toEqual({
      date: dateKey,
      cardsReviewed: 0,
      studySeconds: 1500,
    });
  });

  test('logReviewSession avec dailyStudySeconds: 0 enregistre StudySession mais ajoute 0 s à dailyActivity.studySeconds', async () => {
    const { subject } = await seedHierarchy();
    const started = new Date(2026, 4, 21, 9, 0, 0, 0);
    const ended = new Date(2026, 4, 21, 9, 15, 0, 0);
    const dateKey = toLocalDateKey(ended);

    await logReviewSession({
      subjectId: subject.id,
      durationSeconds: 900,
      cardsReviewed: 10,
      startedAt: started.toISOString(),
      endedAt: ended.toISOString(),
      dailyStudySeconds: 0,
    });

    const sessions = await db.studySessions.toArray();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].durationSeconds).toBe(900);
    expect(sessions[0].cardsReviewed).toBe(10);

    expect(await db.dailyActivity.get(dateKey)).toEqual({
      date: dateKey,
      cardsReviewed: 0,
      studySeconds: 0,
    });
  });
});
