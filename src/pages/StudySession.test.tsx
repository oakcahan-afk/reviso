import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, test, vi } from 'vitest';
import { createCard, deleteCard } from '../db/cards';
import { db } from '../db/database';
import { createNode } from '../db/hierarchy';
import { createQuestion } from '../db/questions';
import * as reviewsDb from '../db/reviews';
import { upsertStudySheet } from '../db/studySheets';
import { routes } from '../router';
import type { Card, StudySessionConfig } from '../types';

function renderSession(state?: StudySessionConfig) {
  const initialEntry = state
    ? { pathname: '/session', state }
    : '/session';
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

async function createFlashcard(
  chapterId: string,
  front: string,
  back: string,
  hint?: string,
): Promise<Card> {
  return createCard({
    chapterId,
    type: 'flashcard',
    tags: [],
    front,
    back,
    hint,
  });
}

async function createQcmCard(chapterId: string): Promise<Card> {
  return createCard({
    chapterId,
    type: 'qcm',
    tags: ['Annale 2025'],
    front: 'Quelles propositions sont vraies pour une réaction SN1 ?',
    options: [
      { id: 'A', text: 'Passe par un carbocation', isCorrect: true },
      { id: 'B', text: 'Cinétique d’ordre 2', isCorrect: false },
      { id: 'C', text: 'Favorisée par solvant protique', isCorrect: true },
    ],
  });
}

describe('StudySessionPage (#/session)', () => {
  test('1. Accès direct sans location.state affiche un état propre avec lien vers /entrainement', async () => {
    renderSession();

    expect(
      await screen.findByText(/aucune session active/i),
    ).toBeInTheDocument();
    const backLink = screen.getByRole('link', {
      name: /retour à l’entraînement|retour à l'entraînement/i,
    });
    expect(backLink).toHaveAttribute('href', '/entrainement');
  });

  test('2. Flux FSRS clavier complet : Espace révèle, affiche 1-4 + intervalles, touche 3 sauvegarde cardProgress + dailyActivity et fin de session enregistre studySessions', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const c1 = await createFlashcard(
      chapter.id,
      'Définition de nucléophile ?',
      'Espèce riche en électrons.',
    );
    const c2 = await createFlashcard(
      chapter.id,
      'Définition d’électrophile ?',
      'Espèce pauvre en électrons.',
    );

    renderSession({
      mode: 'daily',
      title: 'Session du jour',
      cardIds: [c1.id, c2.id],
      updateFsrs: true,
      subjectId: subject.id,
      returnTo: '/entrainement',
    });

    // Carte 1 affichée, verso masqué
    expect(
      await screen.findByText('Définition de nucléophile ?'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Espèce riche en électrons.'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /À revoir/i }),
    ).not.toBeInTheDocument();

    // Espace révèle la flashcard et affiche les 4 boutons FSRS avec intervalles
    await user.keyboard(' ');
    expect(
      await screen.findByText('Espèce riche en électrons.'),
    ).toBeInTheDocument();

    const btnAgain = screen.getByRole('button', { name: /À revoir/i });
    const btnHard = screen.getByRole('button', { name: /Difficile/i });
    const btnGood = screen.getByRole('button', { name: /Bien/i });
    const btnEasy = screen.getByRole('button', { name: /Facile/i });
    for (const btn of [btnAgain, btnHard, btnGood, btnEasy]) {
      expect(btn).toBeInTheDocument();
      // Chaque bouton affiche un libellé d'intervalle (min, h, j, mois, an)
      expect(btn.textContent).toMatch(/(< 1 min|\d+\s*(min|h|j|mois|an))/i);
    }

    // Touche '3' (Bien) sauvegarde cardProgress + dailyActivity et passe à la carte 2
    await user.keyboard('3');

    expect(
      await screen.findByText('Définition d’électrophile ?'),
    ).toBeInTheDocument();

    await waitFor(async () => {
      const progress1 = await db.cardProgress.get(c1.id);
      expect(progress1).toBeDefined();
      expect(progress1?.reps).toBe(1);
      expect(progress1?.totalAttempts).toBe(1);
      expect(progress1?.correctAttempts).toBe(1);
    });

    const activitiesAfterFirst = await db.dailyActivity.toArray();
    expect(activitiesAfterFirst).toHaveLength(1);
    expect(activitiesAfterFirst[0].cardsReviewed).toBe(1);

    // Révèle et note '4' (Facile) sur la carte 2
    await user.keyboard(' ');
    expect(
      await screen.findByText('Espèce pauvre en électrons.'),
    ).toBeInTheDocument();
    await user.keyboard('4');

    // c1 (nouvelle carte notée 'Bien' -> étape courte 10 min) revient en fin de file pour validation finale
    expect(
      await screen.findByText('Définition de nucléophile ?'),
    ).toBeInTheDocument();
    await user.keyboard(' ');
    expect(
      await screen.findByText('Espèce riche en électrons.'),
    ).toBeInTheDocument();
    await user.keyboard('3');

    expect(
      await screen.findByRole('heading', { name: /session terminée/i }),
    ).toBeInTheDocument();

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].cardsReviewed).toBe(3);
      expect(sessions[0].subjectId).toBe(subject.id);
    });

    const activitiesAtEnd = await db.dailyActivity.toArray();
    expect(activitiesAtEnd[0].cardsReviewed).toBe(3);
  });

  test('3. Flux QCM assisté : cocher option(s) + Espace valide et affiche le bandeau de score au-dessus des boutons 1-4', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const qcm = await createQcmCard(chapter.id);

    renderSession({
      mode: 'daily',
      title: 'QCM du jour',
      cardIds: [qcm.id],
      updateFsrs: true,
    });

    expect(
      await screen.findByText(/réaction SN1/i),
    ).toBeInTheDocument();

    // Coche uniquement A (C est oubliée => 1 faute => 0,5 / 1 pt · 1 faute)
    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[0]);
    expect(checkboxes[0]).toBeChecked();

    // Espace valide le QCM même si la case à cocher vient d'être cliquée
    await user.keyboard(' ');

    expect(await screen.findByText(/0,5 \/ 1 pt/i)).toBeInTheDocument();
    expect(screen.getByText(/1 faute/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Bien/i }),
    ).toBeInTheDocument();
  });

  test('4. Mode libre (updateFsrs: false) : affiche "Carte suivante" sans 1-4, Espace avance et n’écrit pas dans cardProgress', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Question libre 1', 'Réponse libre 1');
    const c2 = await createFlashcard(chapter.id, 'Question libre 2', 'Réponse libre 2');

    renderSession({
      mode: 'targeted',
      title: 'Révision ciblée libre',
      cardIds: [c1.id, c2.id],
      updateFsrs: false,
    });

    expect(await screen.findByText('Question libre 1')).toBeInTheDocument();

    await user.keyboard(' ');
    expect(await screen.findByText('Réponse libre 1')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /carte suivante/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /À revoir/i }),
    ).not.toBeInTheDocument();

    // Espace avance à la carte suivante
    await user.keyboard(' ');
    expect(await screen.findByText('Question libre 2')).toBeInTheDocument();

    expect(await db.cardProgress.count()).toBe(0);
    const activities = await db.dailyActivity.toArray();
    expect(activities).toHaveLength(1);
    expect(activities[0].cardsReviewed).toBe(1);
  });

  test('5. Review Focus #5 : noter 1 (À revoir) réinsère dans la file (plafonné à 5 re-mises) et touche E édite la carte en direct sans réinitialiser la file', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Recto initial', 'Verso initial');

    renderSession({
      mode: 'daily',
      title: 'Session requeue',
      cardIds: [c1.id],
      updateFsrs: true,
    });

    expect(await screen.findByText('Recto initial')).toBeInTheDocument();

    // Touche 'E' ouvre CardEditorModal
    await user.keyboard('e');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/modifier la carte/i)).toBeInTheDocument();

    const rectoInput = within(dialog).getByLabelText(/recto/i);
    await user.clear(rectoInput);
    await user.type(rectoInput, 'Recto modifié en direct');
    await user.click(
      within(dialog).getByRole('button', {
        name: /enregistrer les modifications/i,
      }),
    );

    // La modale se ferme et le nouveau texte est visible immédiatement
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(
      await screen.findByText('Recto modifié en direct'),
    ).toBeInTheDocument();

    // Noter '1' (À revoir) 6 fois : 1 présentation initiale + 5 re-mises max -> termine après la 6e note
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      expect(
        await screen.findByText('Recto modifié en direct'),
      ).toBeInTheDocument();
      await user.keyboard(' ');
      expect(await screen.findByText('Verso initial')).toBeInTheDocument();
      await user.keyboard('1');
      await waitFor(() => {
        expect(screen.queryByText('Verso initial')).not.toBeInTheDocument();
      });
    }

    expect(
      await screen.findByRole('heading', { name: /session terminée/i }),
    ).toBeInTheDocument();

    const progress = await db.cardProgress.get(c1.id);
    expect(progress?.totalAttempts).toBe(6);
  });

  test('6. Ajout d’indice à la volée : H bascule un indice existant, et sur carte sans indice ouvre le champ rapide et enregistre hint via updateCard', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const cWithHint = await createFlashcard(
      chapter.id,
      'Carte avec indice',
      'Réponse 1',
      'Indice déjà présent',
    );
    const cWithoutHint = await createFlashcard(
      chapter.id,
      'Carte sans indice',
      'Réponse 2',
    );

    renderSession({
      mode: 'targeted',
      title: 'Session indices',
      cardIds: [cWithHint.id, cWithoutHint.id],
      updateFsrs: false,
    });

    expect(await screen.findByText('Carte avec indice')).toBeInTheDocument();
    expect(screen.queryByText('Indice déjà présent')).not.toBeInTheDocument();

    // H affiche l'indice existant, puis le masque
    await user.keyboard('h');
    expect(await screen.findByText('Indice déjà présent')).toBeInTheDocument();
    await user.keyboard('h');
    await waitFor(() => {
      expect(screen.queryByText('Indice déjà présent')).not.toBeInTheDocument();
    });

    // Passe à la carte sans indice
    await user.keyboard(' ');
    await user.keyboard(' ');
    expect(await screen.findByText('Carte sans indice')).toBeInTheDocument();

    // H ouvre l'ajout rapide d'indice
    await user.keyboard('h');
    const dialog = await screen.findByRole('dialog');
    const hintInput = within(dialog).getByLabelText(/indice/i);
    await user.type(hintInput, 'Nouvel indice rapide');
    await user.click(
      within(dialog).getByRole('button', { name: /enregistrer/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // L'indice enregistré est persisté en base et visible sur la carte
    expect(await screen.findByText('Nouvel indice rapide')).toBeInTheDocument();
    const updated = await db.cards.get(cWithoutHint.id);
    expect(updated?.hint).toBe('Nouvel indice rapide');
  });

  test('7. Review Focus #2 : F ouvre Fiche, Q ouvre Questions, Échap ferme le panneau actif ; Espace et 1-4 sont ignorés quand un panneau ou champ texte est ouvert', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(
      chapter.id,
      'Question panneaux',
      'Réponse panneaux',
    );

    renderSession({
      mode: 'daily',
      title: 'Session panneaux',
      cardIds: [c1.id],
      updateFsrs: true,
    });

    expect(await screen.findByText('Question panneaux')).toBeInTheDocument();

    // Touche 'F' ouvre le panneau Fiche de synthèse du chapitre courant
    await user.keyboard('f');
    const sheetPanel = await screen.findByRole('dialog', {
      name: /fiche de synthèse/i,
    });
    expect(
      within(sheetPanel).getByRole('heading', {
        name: /fiche de synthèse — alcènes et alcynes/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(sheetPanel).getByLabelText(/contenu markdown/i),
    ).toBeInTheDocument();
    expect(
      within(sheetPanel).getByRole('button', { name: 'Enregistrer' }),
    ).toBeInTheDocument();

    // Tant que le panneau F est ouvert, Espace ne révèle PAS la carte
    await user.keyboard(' ');
    expect(screen.queryByText('Réponse panneaux')).not.toBeInTheDocument();

    // Échap ferme le panneau F
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /fiche de synthèse/i }),
      ).not.toBeInTheDocument();
    });

    // Touche 'Q' ouvre le panneau Carnet de questions
    await user.keyboard('q');
    const questionPanel = await screen.findByRole('dialog', {
      name: /carnet de questions/i,
    });
    expect(
      within(questionPanel).getByText(/Chimie organique/i),
    ).toBeInTheDocument();
    expect(
      within(questionPanel).getByText(/Alcènes et alcynes/i),
    ).toBeInTheDocument();
    expect(
      within(questionPanel).getByRole('button', {
        name: /ajouter au carnet/i,
      }),
    ).toBeInTheDocument();

    // Échap ferme le panneau Q
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /carnet de questions/i }),
      ).not.toBeInTheDocument();
    });

    // Révèle la carte puis ouvre la modale d'indice (champ texte focalisé) : '3' doit être ignoré
    await user.keyboard(' ');
    expect(await screen.findByText('Réponse panneaux')).toBeInTheDocument();

    await user.keyboard('h');
    const hintDialog = await screen.findByRole('dialog');
    const hintInput = within(hintDialog).getByLabelText(/indice/i);
    await user.type(hintInput, '3');

    // La note '3' n'a pas été déclenchée
    expect(await db.cardProgress.count()).toBe(0);
    expect(hintInput).toHaveValue('3');

    // Échap ferme la modale d'indice sans quitter la session
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Réponse panneaux')).toBeInTheDocument();
  });

  test('8. Sortie anticipée enregistre la session une seule fois et saute proprement une carte absente', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Carte conservée', 'Réponse conservée');
    const c2 = await createFlashcard(chapter.id, 'Carte suivante après saut', 'Réponse 2');

    renderSession({
      mode: 'targeted',
      title: 'Session sortie anticipée',
      cardIds: ['id-introuvable', c1.id, c2.id],
      updateFsrs: false,
      returnTo: '/entrainement',
    });

    // La carte inexistante est sautée proprement
    expect(await screen.findByText('Carte conservée')).toBeInTheDocument();

    // Révèle et avance sur c1
    await user.keyboard(' ');
    await user.keyboard(' ');
    expect(
      await screen.findByText('Carte suivante après saut'),
    ).toBeInTheDocument();

    // Échap ouvre la confirmation de sortie avec le singulier français exact pour 1 carte révisée
    await user.keyboard('{Escape}');
    const confirmDialog = await screen.findByRole('dialog');
    expect(
      within(confirmDialog).getByText(
        'Votre carte déjà révisée a été enregistrée.',
      ),
    ).toBeInTheDocument();
    await user.click(
      within(confirmDialog).getByRole('button', { name: 'Quitter' }),
    );

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].cardsReviewed).toBe(1);
    });
  });

  test('9. Affiche le badge Points faibles si la carte est déjà marquée et alerte en fin de session si elle le devient', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Carte fragile', 'Réponse fragile');

    // Prépare c1 en état Review avec 2 lapses : un nouvel échec (1) la fera passer à lapses = 3 -> Points faibles
    await db.cardProgress.put({
      cardId: c1.id,
      due: new Date(Date.now() - 86_400_000).toISOString(),
      stability: 4,
      difficulty: 6,
      elapsed_days: 4,
      scheduled_days: 4,
      learning_steps: 0,
      reps: 5,
      lapses: 2,
      state: 2, // State.Review
      last_review: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      firstReviewedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      isWeakPoint: false,
      totalAttempts: 5,
      correctAttempts: 3,
    });

    renderSession({
      mode: 'daily',
      title: 'Session points faibles',
      cardIds: [c1.id],
      updateFsrs: true,
    });

    expect(await screen.findByText('Carte fragile')).toBeInTheDocument();
    expect(screen.queryByText('Points faibles')).not.toBeInTheDocument();

    // Note '1' -> lapses passe à 3, isWeakPoint devient true, carte re-mise en file
    await user.keyboard(' ');
    await user.keyboard('1');

    // À la réapparition, le badge Points faibles est visible sur la carte
    expect(await screen.findByText('Points faibles')).toBeInTheDocument();

    // Note '4' (Facile) -> termine la session et affiche l'alerte Points faibles
    await user.keyboard(' ');
    await user.keyboard('4');

    expect(
      await screen.findByRole('heading', { name: /session terminée/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1 carte a rejoint vos Points faibles/i),
    ).toBeInTheDocument();
  });

  test('10. Supprimer la carte courante déjà révélée réinitialise revealed, hintVisible et qcmGradeResult pour la carte suivante', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const qcmWithHint = await createCard({
      chapterId: chapter.id,
      type: 'qcm',
      tags: ['Annale 2025'],
      front: 'QCM qui va être supprimé',
      hint: 'Indice du QCM supprimé',
      options: [
        { id: 'A', text: 'Proposition vraie', isCorrect: true },
        { id: 'B', text: 'Proposition fausse', isCorrect: false },
      ],
    });
    const nextFlashcard = await createFlashcard(
      chapter.id,
      'Recto de la carte suivante',
      'Verso de la carte suivante',
      'Indice de la carte suivante',
    );

    renderSession({
      mode: 'daily',
      title: 'Session suppression en direct',
      cardIds: [qcmWithHint.id, nextFlashcard.id],
      updateFsrs: true,
    });

    expect(
      await screen.findByText('QCM qui va être supprimé'),
    ).toBeInTheDocument();

    // Affiche l'indice, coche A et valide le QCM -> revealed = true + bandeau de score affiché
    await user.keyboard('h');
    expect(
      await screen.findByText('Indice du QCM supprimé'),
    ).toBeInTheDocument();
    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[0]);
    await user.keyboard(' ');

    expect(await screen.findByText(/1 \/ 1 pt/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bien/i })).toBeInTheDocument();

    // Supprime la carte courante en base (ex. depuis un autre onglet)
    await deleteCard(qcmWithHint.id);

    // La carte suivante s'affiche NON révélée, sans l'indice et sans le bandeau de score de l'ancienne carte
    expect(
      await screen.findByText('Recto de la carte suivante'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText('Verso de la carte suivante'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Indice de la carte suivante'),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/1 \/ 1 pt/i)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Bien/i }),
      ).not.toBeInTheDocument();
    });
  });

  test('11. Erreur de persistance sur notation ou sortie ne lève pas de rejet non géré et affiche une alerte non bloquante', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Carte erreur DB', 'Réponse erreur DB');

    const recordSpy = vi
      .spyOn(reviewsDb, 'recordCardReview')
      .mockRejectedValueOnce(new Error('DB write failed'));
    const logSpy = vi
      .spyOn(reviewsDb, 'logReviewSession')
      .mockRejectedValueOnce(new Error('Log write failed'));

    try {
      const { router } = renderSession({
        mode: 'daily',
        title: 'Session erreur persistance',
        cardIds: [c1.id],
        updateFsrs: true,
        returnTo: '/entrainement',
      });

      expect(await screen.findByText('Carte erreur DB')).toBeInTheDocument();
      await user.keyboard(' ');
      expect(await screen.findByText('Réponse erreur DB')).toBeInTheDocument();

      // Premier essai échoue -> alerte non bloquante, reste sur la carte
      await user.keyboard('3');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /impossible d'enregistrer/i,
      );
      expect(screen.getByText('Carte erreur DB')).toBeInTheDocument();

      // Sortie anticipée malgré l'échec de logReviewSession -> navigue proprement vers returnTo
      await user.keyboard('{Escape}');
      const confirmDialog = await screen.findByRole('dialog');
      await user.click(
        within(confirmDialog).getByRole('button', { name: 'Quitter' }),
      );

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/entrainement');
      });
    } finally {
      recordSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  test('12. Panneau F : affiche la fiche existante, bascule Chapitre / Sous-chapitre, crée une fiche sans perdre la session et protège Échap sur ConfirmDialog imbriquée', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const subchapter = await createNode(chapter.id, 'Hydrogénation');
    await upsertStudySheet({
      chapterId: chapter.id,
      subchapterId: null,
      title: 'Synthèse Alcènes',
      contentMarkdown: 'Rappel général sur les alcènes.',
      existingMediaIds: [],
    });

    const subCard = await createCard({
      chapterId: chapter.id,
      subchapterId: subchapter.id,
      type: 'flashcard',
      tags: [],
      front: 'Catalyseur de Lindlar ?',
      back: 'Pd désactivé',
    });

    renderSession({
      mode: 'daily',
      title: 'Session fiche',
      cardIds: [subCard.id],
      updateFsrs: true,
      subjectId: subject.id,
    });

    expect(
      await screen.findByText('Catalyseur de Lindlar ?'),
    ).toBeInTheDocument();

    // Ouvre le panneau F : seule la fiche chapitre existe, donc elle s'affiche par défaut
    await user.keyboard('f');
    const sheetPanel = await screen.findByRole('dialog', {
      name: /fiche de synthèse/i,
    });
    expect(
      await within(sheetPanel).findByText('Rappel général sur les alcènes.'),
    ).toBeInTheDocument();

    // Sélecteur segmenté Chapitre / Sous-chapitre présent
    const chapterSwitch = within(sheetPanel).getByRole('button', {
      name: /chapitre\s*:\s*alcènes et alcynes/i,
    });
    const subchapterSwitch = within(sheetPanel).getByRole('button', {
      name: /sous-chapitre\s*:\s*hydrogénation/i,
    });
    expect(chapterSwitch).toHaveAttribute('aria-pressed', 'true');
    expect(subchapterSwitch).toHaveAttribute('aria-pressed', 'false');

    // Bascule sur le sous-chapitre (aucune fiche encore -> formulaire de création pré-rempli)
    await user.click(subchapterSwitch);
    expect(subchapterSwitch).toHaveAttribute('aria-pressed', 'true');

    const titleInput = within(sheetPanel).getByLabelText(/^titre$/i);
    expect(titleInput).toHaveValue('Hydrogénation');
    const markdownInput =
      within(sheetPanel).getByLabelText(/contenu markdown/i);
    await user.type(markdownInput, 'Alcynes → alcènes cis avec Lindlar.');
    await user.click(
      within(sheetPanel).getByRole('button', { name: 'Enregistrer' }),
    );

    // La fiche sous-chapitre est créée et affichée en lecture dans le panneau
    expect(
      await within(sheetPanel).findByText(
        'Alcynes → alcènes cis avec Lindlar.',
      ),
    ).toBeInTheDocument();
    const savedSheets = await db.studySheets
      .where('chapterId')
      .equals(chapter.id)
      .toArray();
    expect(savedSheets).toHaveLength(2);
    expect(
      savedSheets.find((s) => s.subchapterId === subchapter.id)?.contentMarkdown,
    ).toBe('Alcynes → alcènes cis avec Lindlar.');

    // Ouvre la ConfirmDialog imbriquée de suppression de fiche
    await user.click(
      within(sheetPanel).getByRole('button', { name: /^supprimer$/i }),
    );
    const confirmDelete = await screen.findByRole('dialog', {
      name: /supprimer la fiche de synthèse/i,
    });
    expect(confirmDelete).toBeInTheDocument();

    // 1er Échap ferme uniquement la ConfirmDialog imbriquée, pas le tiroir F
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', {
          name: /supprimer la fiche de synthèse/i,
        }),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('dialog', { name: /fiche de synthèse/i }),
    ).toBeInTheDocument();

    // 2e Échap ferme le tiroir F sans perdre la carte en cours
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /fiche de synthèse/i }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText('Catalyseur de Lindlar ?')).toBeInTheDocument();
    expect(screen.queryByText('Pd désactivé')).not.toBeInTheDocument();

    // Rouvrir F : la fiche sous-chapitre existe désormais, elle est sélectionnée par défaut
    await user.keyboard('f');
    const reopenedPanel = await screen.findByRole('dialog', {
      name: /fiche de synthèse/i,
    });
    expect(
      await within(reopenedPanel).findByText(
        'Alcynes → alcènes cis avec Lindlar.',
      ),
    ).toBeInTheDocument();
    expect(
      within(reopenedPanel).getByRole('button', {
        name: /sous-chapitre\s*:\s*hydrogénation/i,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('13. Panneau Q : ajoute une question pré-liée à (subjectId, chapterId, cardId), l’affiche immédiatement avec badge "Cette carte" et permet de la marquer résolue', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const c1 = await createFlashcard(chapter.id, 'Carte Q1', 'Réponse Q1');
    const c2 = await createFlashcard(chapter.id, 'Carte Q2', 'Réponse Q2');

    // Question déjà existante sur une autre carte du même chapitre (résolue)
    const existingOther = await createQuestion({
      subjectId: subject.id,
      chapterId: chapter.id,
      cardId: c2.id,
      text: 'Question déjà résolue du chapitre',
    });
    await db.questions.update(existingOther.id, {
      resolved: true,
      resolvedAt: new Date().toISOString(),
    });

    renderSession({
      mode: 'daily',
      title: 'Session carnet',
      cardIds: [c1.id, c2.id],
      updateFsrs: true,
      subjectId: subject.id,
    });

    expect(await screen.findByText('Carte Q1')).toBeInTheDocument();

    await user.keyboard('q');
    const questionPanel = await screen.findByRole('dialog', {
      name: /carnet de questions/i,
    });

    // La question du chapitre sur c2 apparaît sans badge "Cette carte"
    expect(
      await within(questionPanel).findByText('Question déjà résolue du chapitre'),
    ).toBeInTheDocument();
    expect(
      within(questionPanel).queryByText('Cette carte'),
    ).not.toBeInTheDocument();

    // Ajout d'une nouvelle question pré-liée à c1
    const input = within(questionPanel).getByLabelText(/nouvelle question/i);
    await user.type(
      input,
      'Pourquoi le carbocation tertiaire est-il plus stable ?',
    );
    await user.click(
      within(questionPanel).getByRole('button', {
        name: /ajouter au carnet/i,
      }),
    );

    // Affichée immédiatement avec le badge "Cette carte"
    expect(
      await within(questionPanel).findByText(
        'Pourquoi le carbocation tertiaire est-il plus stable ?',
      ),
    ).toBeInTheDocument();
    expect(within(questionPanel).getByText('Cette carte')).toBeInTheDocument();
    expect(input).toHaveValue('');

    // Vérifie l'enregistrement en base
    const allQuestions = await db.questions.toArray();
    const created = allQuestions.find(
      (q) =>
        q.text === 'Pourquoi le carbocation tertiaire est-il plus stable ?',
    );
    expect(created).toBeDefined();
    expect(created?.subjectId).toBe(subject.id);
    expect(created?.chapterId).toBe(chapter.id);
    expect(created?.cardId).toBe(c1.id);
    expect(created?.resolved).toBe(false);

    // Marquer résolue à la volée
    await user.click(
      within(questionPanel).getByRole('button', { name: /marquer résolue/i }),
    );

    await waitFor(async () => {
      const updated = await db.questions.get(created!.id);
      expect(updated?.resolved).toBe(true);
      expect(updated?.resolvedAt).toBeTruthy();
    });
  });

  test('14. Review Focus #4 : saisie dans F/Q ignore 1/3/Espace/h/e/f/q sur la carte, Tab boucle dans le tiroir et Échap restaure le focus', async () => {
    const user = userEvent.setup();
    const { subject, chapter } = await seedHierarchy();
    const c1 = await createFlashcard(
      chapter.id,
      'Carte focus isolation',
      'Réponse focus isolation',
      'Indice caché',
    );

    renderSession({
      mode: 'daily',
      title: 'Session focus',
      cardIds: [c1.id],
      updateFsrs: true,
      subjectId: subject.id,
    });

    expect(
      await screen.findByText('Carte focus isolation'),
    ).toBeInTheDocument();

    // Ouvre le panneau Questions en focalisant d'abord le bouton déclencheur
    const openQuestionsBtn = screen.getByRole('button', {
      name: /ouvrir le carnet de questions/i,
    });
    openQuestionsBtn.focus();
    expect(openQuestionsBtn).toHaveFocus();
    await user.click(openQuestionsBtn);

    const questionPanel = await screen.findByRole('dialog', {
      name: /carnet de questions/i,
    });

    // Le focus initial entre dans le tiroir
    await waitFor(() => {
      expect(questionPanel.contains(document.activeElement)).toBe(true);
    });

    // Tab boucle dans le tiroir sans jamais en sortir
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(questionPanel.contains(document.activeElement)).toBe(true);
    }
    // Shift+Tab boucle aussi à l'intérieur du tiroir
    for (let i = 0; i < 4; i += 1) {
      await user.tab({ shift: true });
      expect(questionPanel.contains(document.activeElement)).toBe(true);
    }

    // Saisie de '13 hefq ' dans le textarea du panneau Q
    const qInput = within(questionPanel).getByLabelText(/nouvelle question/i);
    await user.click(qInput);
    await user.type(qInput, '13 hefq ');
    expect(qInput).toHaveValue('13 hefq ');

    // La carte sous-jacente n'est ni révélée, ni notée, ni éditée, ni indice affiché
    expect(
      screen.queryByText('Réponse focus isolation'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Indice caché')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/modifier la carte/i),
    ).not.toBeInTheDocument();
    expect(await db.cardProgress.count()).toBe(0);

    // Échap ferme le tiroir et restaure le focus sur le bouton déclencheur
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /carnet de questions/i }),
      ).not.toBeInTheDocument();
    });
    expect(openQuestionsBtn).toHaveFocus();

    // Vérifie également l'isolation clavier dans le panneau F (édition Markdown)
    const openSheetBtn = screen.getByRole('button', {
      name: /ouvrir la fiche de synthèse/i,
    });
    await user.click(openSheetBtn);
    const sheetPanel = await screen.findByRole('dialog', {
      name: /fiche de synthèse/i,
    });
    const mdInput = within(sheetPanel).getByLabelText(/contenu markdown/i);
    await user.click(mdInput);
    await user.type(mdInput, '13 hefq ');
    expect(mdInput).toHaveValue('13 hefq ');
    expect(
      screen.queryByText('Réponse focus isolation'),
    ).not.toBeInTheDocument();
    expect(await db.cardProgress.count()).toBe(0);

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /fiche de synthèse/i }),
      ).not.toBeInTheDocument();
    });
    expect(openSheetBtn).toHaveFocus();
  });
});
