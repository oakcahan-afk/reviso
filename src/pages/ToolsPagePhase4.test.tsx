import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCard } from '../db/cards';
import { db } from '../db/database';
import { loadDemoData } from '../db/demo';
import { createNode, setArchived } from '../db/hierarchy';
import { createQuestion } from '../db/questions';
import { recordTimerSession } from '../db/timerSessions';
import { renderApp } from '../test/renderApp';

async function seedProgram() {
  const year = await createNode(null, 'L2 Santé');
  const semester = await createNode(year.id, 'Semestre 3');
  const anat = await createNode(semester.id, 'Anatomie');
  const anatCh = await createNode(anat.id, 'Ostéologie');
  const physio = await createNode(semester.id, 'Physiologie');
  const physioCh = await createNode(physio.id, 'Cardiovasculaire');
  const archivedSub = await createNode(semester.id, 'Ancienne UE');
  await setArchived(archivedSub.id, true);

  return { year, semester, anat, anatCh, physio, physioCh, archivedSub };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ToolsPage — Phase 4 (Carnet de questions, Chronomètre, Paramètres)', () => {
  test('Carnet de questions (onglet par défaut) : création, filtres matière/statut, réponse + résolution, suppression confirmée', async () => {
    const user = userEvent.setup();
    const { anat, anatCh, physio, physioCh, archivedSub } = await seedProgram();

    const card = await createCard({
      chapterId: physioCh.id,
      type: 'flashcard',
      tags: [],
      front: 'Débit cardiaque ?',
      back: 'FC × VES',
    });

    await createQuestion({
      subjectId: physio.id,
      chapterId: physioCh.id,
      cardId: card.id,
      text: 'Pourquoi le VES diminue lors d’une tachycardie extrême ?',
    });

    renderApp('/outils');

    await screen.findByRole('heading', { name: 'Outils' });

    const tablist = screen.getByRole('tablist', { name: 'Outils' });
    const questionsTab = within(tablist).getByRole('tab', {
      name: 'Carnet de questions',
    });
    const timerTab = within(tablist).getByRole('tab', {
      name: 'Chronomètre',
    });
    const settingsTab = within(tablist).getByRole('tab', {
      name: 'Paramètres',
    });

    expect(questionsTab).toHaveAttribute('aria-selected', 'true');
    expect(timerTab).toHaveAttribute('aria-selected', 'false');
    expect(settingsTab).toHaveAttribute('aria-selected', 'false');

    // La matière archivée ne doit pas être proposée dans le formulaire ni dans le filtre
    const formSubjectSelect = screen.getByLabelText('Matière');
    expect(
      within(formSubjectSelect).queryByRole('option', { name: archivedSub.name }),
    ).not.toBeInTheDocument();

    // Création d'une nouvelle question liée à Anatomie + Ostéologie
    await user.selectOptions(formSubjectSelect, anat.id);
    const formChapterSelect = screen.getByLabelText(/chapitre/i);
    await user.selectOptions(formChapterSelect, anatCh.id);

    const questionTextarea = screen.getByLabelText('Question');
    await user.type(
      questionTextarea,
      'Quelle est l’orientation du col fémoral ?',
    );
    await user.click(
      screen.getByRole('button', { name: /ajouter la question/i }),
    );

    await screen.findByText('Quelle est l’orientation du col fémoral ?');
    expect(screen.getByText('Anatomie › Ostéologie')).toBeInTheDocument();
    expect(screen.getByText('2 en attente')).toBeInTheDocument();

    // La question liée à la carte affiche un badge discret
    expect(screen.getByText('Carte liée')).toBeInTheDocument();

    // Filtre par matière : Anatomie uniquement
    const filterSubjectSelect = screen.getByLabelText('Filtrer par matière');
    await user.selectOptions(filterSubjectSelect, anat.id);
    expect(
      screen.getByText('Quelle est l’orientation du col fémoral ?'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Pourquoi le VES diminue lors d’une tachycardie extrême ?',
      ),
    ).not.toBeInTheDocument();

    await user.selectOptions(filterSubjectSelect, 'all');
    expect(
      screen.getByText(
        'Pourquoi le VES diminue lors d’une tachycardie extrême ?',
      ),
    ).toBeInTheDocument();

    // Saisie d'une réponse + sauvegarde + bascule Résolue
    const anatQuestionItem = screen
      .getByText('Quelle est l’orientation du col fémoral ?')
      .closest('li') as HTMLElement;

    const answerInput = within(anatQuestionItem).getByLabelText(/réponse/i);
    await user.type(answerInput, 'Environ 125° à 130° d’inclinaison.');
    await user.click(
      within(anatQuestionItem).getByRole('button', {
        name: /enregistrer la réponse/i,
      }),
    );

    await waitFor(async () => {
      const all = await db.questions.toArray();
      const saved = all.find((q) =>
        q.text.includes('orientation du col fémoral'),
      );
      expect(saved?.answer).toBe('Environ 125° à 130° d’inclinaison.');
      expect(saved?.resolved).toBe(false);
    });
    expect(
      await within(anatQuestionItem).findByText('Réponse enregistrée.'),
    ).toBeInTheDocument();

    await user.click(
      within(anatQuestionItem).getByRole('button', {
        name: /marquer résolue/i,
      }),
    );

    await waitFor(async () => {
      const all = await db.questions.toArray();
      const saved = all.find((q) =>
        q.text.includes('orientation du col fémoral'),
      );
      expect(saved?.resolved).toBe(true);
      expect(saved?.resolvedAt).toBeTruthy();
    });

    // Avec le filtre par défaut "En attente", la question résolue disparaît
    await waitFor(() => {
      expect(
        screen.queryByText('Quelle est l’orientation du col fémoral ?'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText('1 en attente')).toBeInTheDocument();

    // Filtre "Résolues" affiche uniquement la question résolue
    const statusFilter = screen.getByRole('group', {
      name: 'Filtrer par statut',
    });
    await user.click(
      within(statusFilter).getByRole('button', { name: 'Résolues' }),
    );
    expect(
      await screen.findByText('Quelle est l’orientation du col fémoral ?'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Pourquoi le VES diminue lors d’une tachycardie extrême ?',
      ),
    ).not.toBeInTheDocument();

    // Filtre "Toutes" affiche les deux et permet de rouvrir puis supprimer avec confirmation
    await user.click(
      within(statusFilter).getByRole('button', { name: 'Toutes' }),
    );
    const resolvedItem = (
      await screen.findByText('Quelle est l’orientation du col fémoral ?')
    ).closest('li') as HTMLElement;

    await user.click(
      within(resolvedItem).getByRole('button', { name: /rouvrir/i }),
    );
    await waitFor(async () => {
      const all = await db.questions.toArray();
      const saved = all.find((q) =>
        q.text.includes('orientation du col fémoral'),
      );
      expect(saved?.resolved).toBe(false);
      expect(saved?.resolvedAt).toBeUndefined();
    });

    const reopenedItem = screen
      .getByText('Quelle est l’orientation du col fémoral ?')
      .closest('li') as HTMLElement;
    await user.click(
      within(reopenedItem).getByRole('button', { name: /supprimer/i }),
    );

    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Supprimer' }),
    );

    await waitFor(async () => {
      const all = await db.questions.toArray();
      expect(all).toHaveLength(1);
    });
    expect(
      screen.queryByText('Quelle est l’orientation du col fémoral ?'),
    ).not.toBeInTheDocument();
  });

  test('Carnet de questions : affiche une invitation quand aucune matière active existe', async () => {
    renderApp('/outils');

    const notice = await screen.findByText(/aucune matière active/i);
    const panel = notice.closest('[role="tabpanel"]') as HTMLElement;
    expect(
      within(panel).getByRole('link', { name: /programme/i }),
    ).toHaveAttribute('href', '/programme');
  });

  test('Chronomètre (?tab=timer) : modes, durées Pomodoro, start/pause/terminer enregistre la session, stats et historique strictement filtré', async () => {
    const baseMs = new Date(2026, 4, 15, 10, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const { anat, physio } = await seedProgram();

    // Seed une session review (NE doit PAS apparaître dans l'historique récent du timer)
    // et une session pomodoro existante (doit apparaître).
    await db.studySessions.add({
      id: 'review-session-1',
      subjectId: physio.id,
      mode: 'review',
      durationSeconds: 300,
      cardsReviewed: 12,
      startedAt: new Date(baseMs - 3_600_000).toISOString(),
      endedAt: new Date(baseMs - 3_300_000).toISOString(),
    });
    await db.dailyActivity.put({
      date: '2026-05-15',
      cardsReviewed: 12,
      studySeconds: 300,
    });
    await recordTimerSession({
      subjectId: physio.id,
      mode: 'pomodoro',
      durationSeconds: 1500,
      startedAt: new Date(baseMs - 7_200_000).toISOString(),
      endedAt: new Date(baseMs - 5_700_000).toISOString(),
    });

    const user = userEvent.setup();
    renderApp('/outils?tab=timer');

    await screen.findByRole('heading', { name: 'Outils' });
    const timerPanel = screen.getByRole('tabpanel', { name: 'Chronomètre' });

    const modeGroup = within(timerPanel).getByRole('group', {
      name: /mode du chronomètre/i,
    });
    const stopwatchBtn = within(modeGroup).getByRole('button', {
      name: 'Chronomètre libre',
    });
    const pomodoroBtn = within(modeGroup).getByRole('button', {
      name: 'Pomodoro',
    });

    expect(stopwatchBtn).toHaveAttribute('aria-pressed', 'true');

    // Passage en Pomodoro + réglage durées travail/pause + sélection matière
    await user.click(pomodoroBtn);
    expect(pomodoroBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(timerPanel).getByText('25:00')).toBeInTheDocument();

    const workInput = within(timerPanel).getByLabelText(/travail \(min\)/i);
    const breakInput = within(timerPanel).getByLabelText(/pause \(min\)/i);
    await user.clear(workInput);
    await user.type(workInput, '10');
    await user.clear(breakInput);
    await user.type(breakInput, '2');
    await user.click(
      within(timerPanel).getByRole('button', { name: /appliquer/i }),
    );
    expect(within(timerPanel).getByText('10:00')).toBeInTheDocument();

    // Repasser en Chronomètre libre pour tester start -> +65s -> pause -> reprendre -> +55s -> terminer
    await user.click(stopwatchBtn);
    const subjectSelect =
      within(timerPanel).getByLabelText(/matière associée/i);
    await user.selectOptions(subjectSelect, anat.id);

    await user.click(
      within(timerPanel).getByRole('button', { name: 'Démarrer' }),
    );
    expect(pomodoroBtn).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(within(timerPanel).getByText('01:05')).toBeInTheDocument();

    await user.click(
      within(timerPanel).getByRole('button', { name: 'Pause' }),
    );
    expect(pomodoroBtn).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(within(timerPanel).getByText('01:05')).toBeInTheDocument();

    await user.click(
      within(timerPanel).getByRole('button', { name: 'Reprendre' }),
    );
    act(() => {
      vi.advanceTimersByTime(55_000);
    });
    expect(within(timerPanel).getByText('02:00')).toBeInTheDocument();

    await user.click(
      within(timerPanel).getByRole('button', {
        name: /terminer et enregistrer/i,
      }),
    );

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      const timerSessions = sessions.filter(
        (s) => s.mode === 'stopwatch' || s.mode === 'pomodoro',
      );
      expect(timerSessions).toHaveLength(2);
      const latest = timerSessions.find((s) => s.mode === 'stopwatch');
      expect(latest?.subjectId).toBe(anat.id);
      expect(latest?.durationSeconds).toBe(120);
    });

    // Vérifier stats Aujourd'hui / Cette semaine (300s review + 1500s pomodoro + 120s stopwatch = 1920s = 32 min)
    const statsRegion = within(timerPanel).getByRole('region', {
      name: /statistiques de temps/i,
    });
    expect(
      within(statsRegion).getAllByText('32 min').length,
    ).toBeGreaterThanOrEqual(2);
    expect(within(statsRegion).getByText('Physiologie')).toBeInTheDocument();
    expect(within(statsRegion).getByText('Anatomie')).toBeInTheDocument();

    // Historique récent : uniquement stopwatch et pomodoro (jamais review)
    const historyRegion = within(timerPanel).getByRole('region', {
      name: /historique récent/i,
    });
    const historyItems = within(historyRegion).getAllByRole('listitem');
    expect(historyItems).toHaveLength(2);
    expect(within(historyRegion).getByText('2 min')).toBeInTheDocument();
    expect(within(historyRegion).getByText('25 min')).toBeInTheDocument();
    expect(within(historyRegion).queryByText('5 min')).not.toBeInTheDocument();

    // Fin automatique d'un cycle Pomodoro affiche la bannière de notification et les boutons pause
    await user.click(pomodoroBtn);
    await user.click(
      within(timerPanel).getByRole('button', { name: 'Démarrer' }),
    );
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });

    await waitFor(() => {
      expect(within(timerPanel).getByRole('status')).toHaveTextContent(
        /Cycle Pomodoro terminé \(10 min enregistrées\)/,
      );
    });
    expect(
      within(timerPanel).getByRole('button', { name: 'Démarrer la pause' }),
    ).toBeInTheDocument();
    expect(
      within(timerPanel).getByRole('button', { name: 'Passer la pause' }),
    ).toBeInTheDocument();
  });

  test('Paramètres (?tab=settings) : rend Apparence, FSRS, Barème QCM et Exemple intacts', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    renderApp('/outils');
    await screen.findByRole('heading', { name: 'Outils' });

    const tablist = screen.getByRole('tablist', { name: 'Outils' });
    await user.click(within(tablist).getByRole('tab', { name: 'Paramètres' }));

    expect(
      await screen.findByRole('heading', { name: 'Apparence' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Répétition espacée (FSRS)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Barème QCM par défaut' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Exemple' }),
    ).toBeInTheDocument();
  });
});
