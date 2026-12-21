import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, test, vi } from 'vitest';
import { createCard } from '../db/cards';
import { db } from '../db/database';
import { createNode, setSeenInClass, updateNode } from '../db/hierarchy';
import * as reviewsDb from '../db/reviews';
import { updateSettings } from '../db/settings';
import { routes } from '../router';
import type { Card, ExamSessionConfig, StudySessionConfig } from '../types';

function renderExam(state?: ExamSessionConfig) {
  const initialEntry = state ? { pathname: '/examen', state } : '/examen';
  const router = createMemoryRouter(routes, {
    initialEntries: [initialEntry],
  });
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

async function seedHierarchy() {
  const year = await createNode(null, 'L2 Chimie');
  const semester = await createNode(year.id, 'Semestre 3');
  const subject = await createNode(semester.id, 'Chimie organique');
  const chapter = await createNode(subject.id, 'Alcènes et alcynes');
  return { year, semester, subject, chapter };
}

async function createQcm(
  chapterId: string,
  front: string,
  opts?: { hint?: string; explanation?: string },
): Promise<Card> {
  return createCard({
    chapterId,
    type: 'qcm',
    tags: ['Annale 2025'],
    front,
    hint: opts?.hint,
    explanation: opts?.explanation,
    options: [
      {
        id: 'A',
        text: 'Passe par un carbocation',
        isCorrect: true,
        explanation: 'Intermédiaire carbocationique plan.',
      },
      {
        id: 'B',
        text: 'Cinétique d’ordre 2',
        isCorrect: false,
        explanation: 'L’ordre global est 1.',
      },
      {
        id: 'C',
        text: 'Favorisée par solvant protique',
        isCorrect: true,
        explanation: 'Le solvant protique stabilise les ions.',
      },
    ],
  });
}

async function createQcs(
  chapterId: string,
  front: string,
  opts?: { hint?: string; explanation?: string },
): Promise<Card> {
  return createCard({
    chapterId,
    type: 'qcs',
    tags: ['Annale 2024'],
    front,
    hint: opts?.hint,
    explanation: opts?.explanation,
    options: [
      { id: 'A', text: 'Hybridation sp', isCorrect: false },
      { id: 'B', text: 'Hybridation sp2', isCorrect: true },
      { id: 'C', text: 'Hybridation sp3', isCorrect: false },
    ],
  });
}

describe('ExamSessionPage (#/examen)', () => {
  test('1. Accès direct sans location.state affiche un état propre avec lien retour /entrainement', async () => {
    renderExam();

    expect(
      await screen.findByText(/aucun examen actif/i),
    ).toBeInTheDocument();
    const backLink = screen.getByRole('link', {
      name: /retour à l’entraînement|retour à l'entraînement/i,
    });
    expect(backLink).toHaveAttribute('href', '/entrainement');
  });

  test('2. Passage examen : navigation libre 1..N, hideHint masque Indice, pas de correction avant rendu, confirmation si questions vides et raccourcis H / Échap', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const q1 = await createQcm(chapter.id, 'Question 1 : mécanisme SN1 ?', {
      hint: 'Pensez au solvant protique polaire.',
      explanation: 'Explication globale Q1.',
    });
    const q2 = await createQcs(chapter.id, 'Question 2 : hybridation alcène ?', {
      explanation: 'Explication globale Q2.',
    });

    const { unmount } = renderExam({
      title: 'Examen blanc Chimie',
      cardIds: [q1.id, q2.id],
      durationMinutes: null,
      hideHint: true,
      subjectId: subject.id,
      returnTo: '/entrainement',
    });

    // Question 1 affichée sans bouton Valider ni Indice
    expect(
      await screen.findByText('Question 1 : mécanisme SN1 ?'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^valider$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /indice/i }),
    ).not.toBeInTheDocument();

    // Touche H ignorée quand hideHint = true
    await user.keyboard('h');
    expect(
      screen.queryByText('Pensez au solvant protique polaire.'),
    ).not.toBeInTheDocument();

    // Sélectionne A sur Q1 : aucune correction ni explication ne s'affiche
    const q1Boxes = screen.getAllByRole('checkbox');
    await user.click(q1Boxes[0]);
    expect(q1Boxes[0]).toBeChecked();
    expect(screen.queryByText(/bonne réponse/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText('Explication globale Q1.'),
    ).not.toBeInTheDocument();

    // Navigation libre vers Q2 via la palette numérotée
    await user.click(screen.getByRole('button', { name: /question 2/i }));
    expect(
      await screen.findByText('Question 2 : hybridation alcène ?'),
    ).toBeInTheDocument();

    // Retour vers Q1 via Précédent : la sélection A est conservée
    await user.click(screen.getByRole('button', { name: /précédent/i }));
    expect(
      await screen.findByText('Question 1 : mécanisme SN1 ?'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')[0]).toBeChecked();

    // Clic sur "Rendre la copie" avec Q2 vide -> ouvre ConfirmDialog
    await user.click(
      screen.getByRole('button', { name: /rendre la copie/i }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1 question/i)).toBeInTheDocument();

    // Touche Échap ferme la confirmation sans soumettre
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(
      screen.getByText('Question 1 : mécanisme SN1 ?'),
    ).toBeInTheDocument();

    unmount();

    // Quand hideHint = false, la touche H affiche/masque l'indice
    renderExam({
      title: 'Examen avec indices',
      cardIds: [q1.id],
      durationMinutes: null,
      hideHint: false,
    });

    expect(
      await screen.findByText('Question 1 : mécanisme SN1 ?'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /indice/i }),
    ).toBeInTheDocument();
    await user.keyboard('h');
    expect(
      await screen.findByText('Pensez au solvant protique polaire.'),
    ).toBeInTheDocument();
    await user.keyboard('h');
    await waitFor(() => {
      expect(
        screen.queryByText('Pensez au solvant protique polaire.'),
      ).not.toBeInTheDocument();
    });
  });

  test('3. Soumission & bilan : note /20 exacte, correction détaillée (filtre Toutes / Erreurs uniquement), et journalisation studySessions + dailyActivity (incrementDailyCards)', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const q1 = await createQcm(chapter.id, 'Énoncé Q1 parfait', {
      explanation: 'Correction complète Q1.',
    });
    const q2 = await createQcm(chapter.id, 'Énoncé Q2 partiel', {
      explanation: 'Correction complète Q2.',
    });
    const q3 = await createQcs(chapter.id, 'Énoncé Q3 blanche', {
      explanation: 'Correction complète Q3.',
    });

    renderExam({
      title: 'Partiel blanc S3',
      cardIds: [q1.id, q2.id, q3.id],
      durationMinutes: 30,
      hideHint: true,
      subjectId: subject.id,
      returnTo: '/entrainement',
    });

    // Q1 : coche A et C -> 1 / 1 pt (sans faute)
    expect(await screen.findByText('Énoncé Q1 parfait')).toBeInTheDocument();
    const q1Boxes = screen.getAllByRole('checkbox');
    await user.click(q1Boxes[0]);
    await user.click(q1Boxes[2]);

    // Q2 : coche uniquement A -> 0,5 / 1 pt (1 faute)
    await user.click(screen.getByRole('button', { name: /suivant/i }));
    expect(await screen.findByText('Énoncé Q2 partiel')).toBeInTheDocument();
    const q2Boxes = screen.getAllByRole('checkbox');
    await user.click(q2Boxes[0]);

    // Q3 laissée vide -> 0 / 1 pt
    // Rendre la copie -> confirmer dans la boîte de dialogue
    await user.click(
      screen.getByRole('button', { name: /rendre la copie/i }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /confirmer|rendre/i }),
    );

    // Note sur 20 exacte : (1 + 0.5 + 0) / 3 * 20 = 10 / 20
    expect(await screen.findByText('10 / 20')).toBeInTheDocument();
    expect(screen.getByText(/1,5 \/ 3/i)).toBeInTheDocument();

    // Correction détaillée : les 3 questions + explications globales visibles en onglet Toutes
    expect(screen.getByText('Énoncé Q1 parfait')).toBeInTheDocument();
    expect(screen.getByText('Énoncé Q2 partiel')).toBeInTheDocument();
    expect(screen.getByText('Énoncé Q3 blanche')).toBeInTheDocument();
    expect(screen.getByText('Correction complète Q1.')).toBeInTheDocument();
    expect(screen.getByText('Correction complète Q2.')).toBeInTheDocument();
    expect(screen.getByText('Correction complète Q3.')).toBeInTheDocument();
    expect(screen.getByText(/0,5 \/ 1 pt/i)).toBeInTheDocument();

    // Filtre "Erreurs uniquement" masque Q1 (sans faute) et garde Q2 & Q3
    await user.click(
      screen.getByRole('button', { name: /erreurs uniquement/i }),
    );
    expect(screen.queryByText('Énoncé Q1 parfait')).not.toBeInTheDocument();
    expect(screen.getByText('Énoncé Q2 partiel')).toBeInTheDocument();
    expect(screen.getByText('Énoncé Q3 blanche')).toBeInTheDocument();

    // Retour sur "Toutes"
    await user.click(screen.getByRole('button', { name: /^toutes/i }));
    expect(screen.getByText('Énoncé Q1 parfait')).toBeInTheDocument();

    // Persistance : 2 questions répondues (Q1 et Q2), Q3 blanche non comptée
    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].cardsReviewed).toBe(2);
      expect(sessions[0].subjectId).toBe(subject.id);
    });

    const activities = await db.dailyActivity.toArray();
    expect(activities).toHaveLength(1);
    expect(activities[0].cardsReviewed).toBe(2);
    expect(activities[0].studySeconds).toBeGreaterThanOrEqual(1);
  });

  test('4. Minuteur atteignant 00:00 (fake timers) déclenche l’auto-soumission une seule fois, note 0 sur questions non répondues et affiche la bannière temps écoulé', async () => {
    const { subject, chapter } = await seedHierarchy();
    const q1 = await createQcs(chapter.id, 'Q1 chronométrée');
    const q2 = await createQcm(chapter.id, 'Q2 laissée vide');

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const user = userEvent.setup();

      renderExam({
        title: 'Examen chrono 1 min',
        cardIds: [q1.id, q2.id],
        durationMinutes: 1,
        hideHint: true,
        subjectId: subject.id,
      });

      expect(await screen.findByText('Q1 chronométrée')).toBeInTheDocument();
      expect(screen.getByText('01:00')).toBeInTheDocument();

      // Répond correctement à Q1 (option B -> 1 pt), laisse Q2 vide (0 pt)
      const radios = screen.getAllByRole('radio');
      await user.click(radios[1]);
      expect(radios[1]).toBeChecked();

      // Avance le minuteur jusqu'à 00:00 et au-delà pour vérifier l'absence de double soumission
      await act(async () => {
        vi.advanceTimersByTime(65_000);
      });

      expect(
        await screen.findByText(/temps écoulé — copie rendue automatiquement/i),
      ).toBeInTheDocument();
      expect(screen.getByText('10 / 20')).toBeInTheDocument();

      await waitFor(async () => {
        const sessions = await db.studySessions.toArray();
        expect(sessions).toHaveLength(1);
        expect(sessions[0].cardsReviewed).toBe(1);
        const activities = await db.dailyActivity.toArray();
        expect(activities).toHaveLength(1);
        expect(activities[0].cardsReviewed).toBe(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test('5. Envoyer mes erreurs en révision appelle sendExamErrorsToReview, avertit si une erreur est en pause sans modifier seenInClass, et Réviser mes erreurs maintenant navigue vers /session avec failedCardIds et updateFsrs: true', async () => {
    const user = userEvent.setup();
    const { subject, chapter: chapterSeen } = await seedHierarchy();
    const chapterPaused = await createNode(subject.id, 'Chapitre pas encore vu');
    await setSeenInClass(chapterPaused.id, false);

    const q1 = await createQcm(chapterSeen.id, 'Erreur chapitre vu');
    const q2 = await createQcs(chapterPaused.id, 'Erreur chapitre en pause');
    const q3 = await createQcs(chapterSeen.id, 'Question réussie');

    const { router } = renderExam({
      title: 'Annale 2025',
      cardIds: [q1.id, q2.id, q3.id],
      durationMinutes: null,
      hideHint: true,
      subjectId: subject.id,
      returnTo: '/entrainement',
    });

    // Q1 : coche B (mauvaise réponse -> 0 pt)
    expect(await screen.findByText('Erreur chapitre vu')).toBeInTheDocument();
    await user.click(screen.getAllByRole('checkbox')[1]);

    // Q2 : coche A (mauvaise réponse -> 0 pt)
    await user.click(screen.getByRole('button', { name: /suivant/i }));
    expect(
      await screen.findByText('Erreur chapitre en pause'),
    ).toBeInTheDocument();
    await user.click(screen.getAllByRole('radio')[0]);

    // Q3 : coche B (bonne réponse -> 1 pt)
    await user.click(screen.getByRole('button', { name: /suivant/i }));
    expect(await screen.findByText('Question réussie')).toBeInTheDocument();
    await user.click(screen.getAllByRole('radio')[1]);

    // Toutes les questions sont répondues : soumission directe sans ConfirmDialog
    await user.click(
      screen.getByRole('button', { name: /rendre la copie/i }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Bilan affiché avec bouton "Envoyer mes erreurs en révision"
    const sendBtn = await screen.findByRole('button', {
      name: /envoyer mes erreurs en révision/i,
    });
    await user.click(sendBtn);

    // Confirmation + avertissement carte en pause
    expect(
      await screen.findByText(/2 erreurs ajoutées à votre Session du jour/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/non vu en cours/i)).toBeInTheDocument();

    // Vérifie que seenInClass n'a PAS été modifié et que seules q1 et q2 ont un cardProgress planifié
    const pausedNodeAfter = await db.hierarchyNodes.get(chapterPaused.id);
    expect(pausedNodeAfter?.seenInClass).toBe(false);
    expect(await db.cardProgress.get(q1.id)).toBeDefined();
    expect(await db.cardProgress.get(q2.id)).toBeDefined();
    expect(await db.cardProgress.get(q3.id)).toBeUndefined();

    // Clic sur "Réviser mes erreurs maintenant" -> navigue vers /session avec failedCardIds & updateFsrs: true
    const reviewNowBtn = screen.getByRole('button', {
      name: /réviser mes erreurs maintenant/i,
    });
    await user.click(reviewNowBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const sessionState = router.state.location.state as StudySessionConfig;
    expect(sessionState.mode).toBe('daily');
    expect(sessionState.cardIds).toEqual([q1.id, q2.id]);
    expect(sessionState.updateFsrs).toBe(true);
    expect(sessionState.subjectId).toBe(subject.id);
    expect(sessionState.returnTo).toBe('/entrainement');

    // StudySessionPage affiche bien la première carte d'erreur
    expect(await screen.findByText('Erreur chapitre vu')).toBeInTheDocument();
  });

  test('6. Barème personnalisé de la matière appliqué sur la note /20 et fermeture automatique de la confirmation si le minuteur expire', async () => {
    const { subject, chapter } = await seedHierarchy();
    await updateNode(subject.id, {
      customGradingScale: {
        zeroErrors: 1,
        oneError: 0.75,
        twoErrors: 0.25,
        threeOrMore: 0,
      },
    });
    const q1 = await createQcm(chapter.id, 'QCM barème matière');
    const q2 = await createQcs(chapter.id, 'QCS non répondue');

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const user = userEvent.setup();

      renderExam({
        title: 'Examen barème personnalisé',
        cardIds: [q1.id, q2.id],
        durationMinutes: 1,
        hideHint: true,
        subjectId: subject.id,
      });

      expect(await screen.findByText('QCM barème matière')).toBeInTheDocument();

      // Coche seulement A (1 faute -> 0,75 pt selon barème matière), laisse Q2 vide (0 pt)
      await user.click(screen.getAllByRole('checkbox')[0]);

      // Ouvre la confirmation alors que Q2 est vide
      await user.click(
        screen.getByRole('button', { name: /rendre la copie/i }),
      );
      expect(await screen.findByRole('dialog')).toBeInTheDocument();

      // Le minuteur expire pendant que la confirmation est ouverte
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });

      // La confirmation se ferme et la copie est rendue automatiquement une seule fois
      expect(
        await screen.findByText(/temps écoulé — copie rendue automatiquement/i),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Note : (0.75 + 0) / 2 * 20 = 7,5 / 20
      expect(screen.getByText('7,5 / 20')).toBeInTheDocument();
      expect(screen.getByText(/0,75 \/ 1 pt/i)).toBeInTheDocument();

      await waitFor(async () => {
        const sessions = await db.studySessions.toArray();
        expect(sessions).toHaveLength(1);
        expect(sessions[0].cardsReviewed).toBe(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test('7. Minuteur ancré sur l’horloge système : visibilitychange recalcule après mise en arrière-plan et auto-soumet si échu', async () => {
    const { subject, chapter } = await seedHierarchy();
    const q1 = await createQcs(chapter.id, 'Q1 horloge système');

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const startMs = new Date('2026-01-01T10:00:00.000Z').getTime();
      vi.setSystemTime(startMs);

      renderExam({
        title: 'Examen arrière-plan',
        cardIds: [q1.id],
        durationMinutes: 2,
        hideHint: true,
        subjectId: subject.id,
      });

      expect(await screen.findByText('Q1 horloge système')).toBeInTheDocument();
      expect(screen.getByText('02:00')).toBeInTheDocument();

      // Simule 75 s passées onglet en arrière-plan sans aucun tick setInterval, puis retour visible
      vi.setSystemTime(startMs + 75_000);
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(screen.getByText('00:45')).toBeInTheDocument();

      // Saut au-delà de la date limite puis retour visible -> auto-soumission
      vi.setSystemTime(startMs + 125_000);
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(
        await screen.findByText(/temps écoulé — copie rendue automatiquement/i),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('8. Repli Dexie sur defaultQcmGradingScale et échec de logReviewSession non bloquant lors du rendu', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    await updateSettings({
      defaultQcmGradingScale: {
        zeroErrors: 1,
        oneError: 0.8,
        twoErrors: 0.4,
        threeOrMore: 0,
      },
    });
    const q1 = await createQcm(chapter.id, 'QCM fallback paramètres');

    const logSpy = vi
      .spyOn(reviewsDb, 'logReviewSession')
      .mockRejectedValueOnce(new Error('QuotaExceededError'));

    try {
      renderExam({
        title: 'Examen erreur persistance',
        cardIds: [q1.id],
        durationMinutes: null,
        hideHint: true,
        subjectId: subject.id,
      });

      expect(
        await screen.findByText('QCM fallback paramètres'),
      ).toBeInTheDocument();

      // Coche A (1 faute -> 0,8 pt selon defaultQcmGradingScale)
      await user.click(screen.getAllByRole('checkbox')[0]);
      await user.click(
        screen.getByRole('button', { name: /rendre la copie/i }),
      );

      // Le bilan et la note /20 s'affichent malgré l'échec de logReviewSession, avec alerte non bloquante
      expect(await screen.findByText('16 / 20')).toBeInTheDocument();
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /historique/i,
      );
    } finally {
      logSpy.mockRestore();
    }
  });
});
