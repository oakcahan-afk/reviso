import { useState } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCard } from '../db/cards';
import { db } from '../db/database';
import { createNode } from '../db/hierarchy';
import { toLocalDateKey } from '../engine/fsrs';
import { routes } from '../router';
import type { StudySessionConfig } from '../types';
import { TimerProvider } from './TimerContext';
import { formatClockMmSs, useTimer } from './timerTypes';

function TimerProbe() {
  const timer = useTimer();
  const [stopError, setStopError] = useState('');
  return (
    <div>
      <span data-testid="mode">{timer.mode}</span>
      <span data-testid="phase">{timer.phase}</span>
      <span data-testid="status">{timer.status}</span>
      <span data-testid="subject-id">{timer.subjectId ?? ''}</span>
      <span data-testid="elapsed">{timer.elapsedSeconds}</span>
      <span data-testid="display">{formatClockMmSs(timer.displaySeconds)}</span>
      <span data-testid="notice">{timer.lastNotice ?? ''}</span>
      <span data-testid="stop-error">{stopError}</span>
      <button type="button" onClick={() => timer.setMode('pomodoro')}>
        Mode Pomodoro
      </button>
      <button type="button" onClick={() => timer.setMode('stopwatch')}>
        Mode Chrono
      </button>
      <button
        type="button"
        onClick={() => timer.setPomodoroDurations(25, 5)}
      >
        Durations 25/5
      </button>
      <button type="button" onClick={() => timer.start()}>
        Start
      </button>
      <button type="button" onClick={() => timer.pause()}>
        Pause
      </button>
      <button type="button" onClick={() => timer.resume()}>
        Resume
      </button>
      <button
        type="button"
        onClick={() => {
          setStopError('');
          void timer.stopAndSave().catch((err: unknown) => {
            setStopError(err instanceof Error ? err.message : 'error');
          });
        }}
      >
        StopAndSave
      </button>
      <button type="button" onClick={() => timer.startBreak()}>
        StartBreak
      </button>
      <button type="button" onClick={() => timer.skipBreak()}>
        SkipBreak
      </button>
      <button type="button" onClick={() => timer.resetDiscard()}>
        ResetDiscard
      </button>
      <button type="button" onClick={() => timer.dismissNotice()}>
        DismissNotice
      </button>
    </div>
  );
}

function renderWithRouter(initialEntry: string | { pathname: string; state?: StudySessionConfig }) {
  const router = createMemoryRouter(routes, {
    initialEntries: [initialEntry],
  });
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

async function seedHierarchyAndCard() {
  const year = await createNode(null, 'L2 Médecine');
  const semester = await createNode(year.id, 'Semestre 3');
  const subject = await createNode(semester.id, 'Biologie cellulaire');
  const chapter = await createNode(subject.id, 'Membrane plasmique');
  const card = await createCard({
    chapterId: chapter.id,
    type: 'flashcard',
    tags: [],
    front: 'Rôle de la pompe Na+/K+ ?',
    back: 'Maintien du potentiel de repos.',
  });
  return { year, semester, subject, chapter, card };
}

function setDocumentVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
});

describe('TimerContext & FloatingTimerBar', () => {
  test('1. Chronomètre libre : start -> +120s -> pause (+60s ignorés) -> resume -> +30s -> stopAndSave enregistre 150s', async () => {
    const baseMs = new Date(2026, 4, 15, 10, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const { subject } = await seedHierarchyAndCard();

    function SubjectSetter() {
      const timer = useTimer();
      return (
        <button type="button" onClick={() => timer.setSubjectId(subject.id)}>
          SetSubject
        </button>
      );
    }

    render(
      <TimerProvider>
        <TimerProbe />
        <SubjectSetter />
      </TimerProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'SetSubject' }));
    await user.click(screen.getByRole('button', { name: 'Start' }));

    expect(screen.getByTestId('status')).toHaveTextContent('running');
    expect(screen.getByTestId('display')).toHaveTextContent('00:00');

    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(screen.getByTestId('elapsed')).toHaveTextContent('120');
    expect(screen.getByTestId('display')).toHaveTextContent('02:00');

    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByTestId('status')).toHaveTextContent('paused');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('elapsed')).toHaveTextContent('120');

    await user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByTestId('status')).toHaveTextContent('running');

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId('elapsed')).toHaveTextContent('150');
    expect(screen.getByTestId('display')).toHaveTextContent('02:30');

    await user.click(screen.getByRole('button', { name: 'StopAndSave' }));

    await waitFor(async () => {
      expect(screen.getByTestId('status')).toHaveTextContent('idle');
      expect(screen.getByTestId('display')).toHaveTextContent('00:00');
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].mode).toBe('stopwatch');
      expect(sessions[0].durationSeconds).toBe(150);
      expect(sessions[0].subjectId).toBe(subject.id);

      const activity = await db.dailyActivity.get(
        toLocalDateKey(new Date(baseMs)),
      );
      expect(activity?.studySeconds).toBe(150);
    });
  });

  test('2. Pomodoro 25/5 en onglet throttlé (Date jump + visibilitychange) : enregistre UNE seule session à 00:00, puis la fin de pause n’écrit rien', async () => {
    const baseMs = new Date(2026, 4, 15, 14, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    render(
      <TimerProvider>
        <TimerProbe />
      </TimerProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mode Pomodoro' }));
    await user.click(screen.getByRole('button', { name: 'Durations 25/5' }));
    expect(screen.getByTestId('display')).toHaveTextContent('25:00');

    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByTestId('phase')).toHaveTextContent('work');
    expect(screen.getByTestId('status')).toHaveTextContent('running');

    // Simule un onglet throttlé qui se réveille après 25 min (+2s)
    await act(async () => {
      vi.setSystemTime(baseMs + 25 * 60 * 1000 + 2000);
      setDocumentVisibility('visible');
      // Un second tick/visibility ne doit pas créer de doublon
      setDocumentVisibility('visible');
    });

    await waitFor(async () => {
      expect(screen.getByTestId('phase')).toHaveTextContent('break');
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(screen.getByTestId('notice')).toHaveTextContent(
        'Cycle Pomodoro terminé (25 min enregistrées) — pause prête.',
      );

      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].mode).toBe('pomodoro');
      expect(sessions[0].durationSeconds).toBe(1500);

      const activity = await db.dailyActivity.get(
        toLocalDateKey(new Date(baseMs)),
      );
      expect(activity?.studySeconds).toBe(1500);
    });

    // Démarrer la pause puis aller jusqu'à la fin des 5 min
    await user.click(screen.getByRole('button', { name: 'StartBreak' }));
    expect(screen.getByTestId('phase')).toHaveTextContent('break');
    expect(screen.getByTestId('status')).toHaveTextContent('running');
    expect(screen.getByTestId('display')).toHaveTextContent('05:00');

    const breakStartMs = Date.now();
    await act(async () => {
      vi.setSystemTime(breakStartMs + 5 * 60 * 1000 + 1000);
      setDocumentVisibility('visible');
    });

    expect(screen.getByTestId('phase')).toHaveTextContent('work');
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
    expect(screen.getByTestId('notice')).toHaveTextContent(
      'Pause terminée — prêt pour un nouveau cycle.',
    );

    // Zéro écriture supplémentaire
    const sessionsAfterBreak = await db.studySessions.toArray();
    expect(sessionsAfterBreak).toHaveLength(1);
    const activityAfterBreak = await db.dailyActivity.get(
      toLocalDateKey(new Date(baseMs)),
    );
    expect(activityAfterBreak?.studySeconds).toBe(1500);
  });

  test('3. Persistance localStorage : remonter TimerProvider restaure le chrono en cours avec le temps écoulé sur Date.now()', async () => {
    const baseMs = new Date(2026, 4, 15, 9, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const firstRender = render(
      <TimerProvider>
        <TimerProbe />
      </TimerProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Start' }));

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByTestId('elapsed')).toHaveTextContent('15');
    expect(localStorage.getItem('reviso-active-timer-v1')).not.toBeNull();

    firstRender.unmount();

    // 80 secondes plus tard pendant que l'application était fermée
    vi.setSystemTime(baseMs + 95_000);

    render(
      <TimerProvider>
        <TimerProbe />
      </TimerProvider>,
    );

    expect(screen.getByTestId('status')).toHaveTextContent('running');
    expect(screen.getByTestId('elapsed')).toHaveTextContent('95');
    expect(screen.getByTestId('display')).toHaveTextContent('01:35');
  });

  test('4. FloatingTimerBar : masqué en idle sans notice, visible dès running/paused dans AppLayout et StudySession avec contrôles fonctionnels', async () => {
    const baseMs = new Date(2026, 4, 15, 11, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const { subject, card } = await seedHierarchyAndCard();

    // En idle sans notice : aucun bandeau flottant dans AppLayout
    const { unmount } = renderWithRouter('/');
    expect(await screen.findByRole('heading', { name: 'Accueil' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /chronomètre/i })).toBeNull();
    unmount();

    // Démarre un chrono dans localStorage (ou via TimerProvider) puis ouvre AppLayout
    localStorage.setItem(
      'reviso-active-timer-v1',
      JSON.stringify({
        mode: 'stopwatch',
        phase: 'work',
        status: 'running',
        subjectId: subject.id,
        workMinutes: 25,
        breakMinutes: 5,
        accumulatedSeconds: 0,
        startedAtMs: baseMs,
        sessionStartedAtIso: new Date(baseMs).toISOString(),
        lastNotice: null,
      }),
    );

    const appView = renderWithRouter('/');
    const timerRegion = await screen.findByRole('region', {
      name: /chronomètre/i,
    });
    expect(timerRegion).toBeInTheDocument();
    expect(
      await within(timerRegion).findByText('Biologie cellulaire'),
    ).toBeInTheDocument();
    expect(within(timerRegion).getByText('00:00')).toBeInTheDocument();
    expect(
      within(timerRegion).getByRole('link', { name: /ouvrir/i }),
    ).toHaveAttribute('href', '/outils?tab=timer');

    const user = userEvent.setup();
    await user.click(within(timerRegion).getByRole('button', { name: /pause/i }));
    expect(
      within(timerRegion).getByRole('button', { name: /reprendre/i }),
    ).toBeInTheDocument();
    await user.click(
      within(timerRegion).getByRole('button', { name: /reprendre/i }),
    );
    appView.unmount();

    // Dans StudySession (#/session) : visible et bouton Terminer fonctionnel
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    renderWithRouter({
      pathname: '/session',
      state: {
        mode: 'daily',
        title: 'Session avec chrono',
        cardIds: [card.id],
        updateFsrs: false,
        subjectId: subject.id,
      },
    });

    const sessionTimerRegion = await screen.findByRole('region', {
      name: /chronomètre/i,
    });
    expect(sessionTimerRegion).toBeInTheDocument();
    expect(within(sessionTimerRegion).getByText('00:10')).toBeInTheDocument();

    await user.click(
      within(sessionTimerRegion).getByRole('button', { name: /terminer/i }),
    );

    await waitFor(async () => {
      expect(screen.queryByRole('region', { name: /chronomètre/i })).toBeNull();
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].mode).toBe('stopwatch');
      expect(sessions[0].durationSeconds).toBe(10);
    });
  });

  test('5. Anti-double-comptage StudySession : soustrait le chevauchement quand le chrono tourne en phase work', async () => {
    const baseMs = new Date(2026, 4, 15, 16, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const { subject, card } = await seedHierarchyAndCard();

    // Le chrono tourne déjà en phase work au lancement de la session
    localStorage.setItem(
      'reviso-active-timer-v1',
      JSON.stringify({
        mode: 'pomodoro',
        phase: 'work',
        status: 'running',
        subjectId: subject.id,
        workMinutes: 25,
        breakMinutes: 5,
        accumulatedSeconds: 0,
        startedAtMs: baseMs,
        sessionStartedAtIso: new Date(baseMs).toISOString(),
        lastNotice: null,
      }),
    );

    renderWithRouter({
      pathname: '/session',
      state: {
        mode: 'targeted',
        title: 'Révision sans double comptage',
        cardIds: [card.id],
        updateFsrs: false,
        subjectId: subject.id,
      },
    });

    expect(
      await screen.findByText('Rôle de la pompe Na+/K+ ?'),
    ).toBeInTheDocument();

    // 60s s'écoulent pendant la révision avec le Pomodoro actif
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    const user = userEvent.setup();
    await user.keyboard(' ');
    expect(
      await screen.findByText('Maintien du potentiel de repos.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /carte suivante/i }));

    expect(
      await screen.findByRole('heading', { name: /session terminée/i }),
    ).toBeInTheDocument();

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      const reviewSession = sessions.find((s) => s.mode === 'review');
      expect(reviewSession).toBeDefined();
      expect(reviewSession?.durationSeconds).toBe(60);

      // Le chrono est toujours en cours, donc la session de révision a ajouté 0s à dailyActivity.studySeconds
      const activity = await db.dailyActivity.get(
        toLocalDateKey(new Date(baseMs)),
      );
      expect(activity?.cardsReviewed).toBe(1);
      expect(activity?.studySeconds).toBe(0);
    });
  });

  test('6. Anti-double-comptage partiel : StudySession de 50s dont 20s avec chrono actif n’ajoute que 30s côté révision', async () => {
    const baseMs = new Date(2026, 4, 15, 17, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const { subject, card } = await seedHierarchyAndCard();

    // Chrono en pause au démarrage de la session (aucun chevauchement au départ)
    localStorage.setItem(
      'reviso-active-timer-v1',
      JSON.stringify({
        mode: 'stopwatch',
        phase: 'work',
        status: 'paused',
        subjectId: subject.id,
        workMinutes: 25,
        breakMinutes: 5,
        accumulatedSeconds: 10,
        startedAtMs: null,
        sessionStartedAtIso: new Date(baseMs - 10_000).toISOString(),
        lastNotice: null,
      }),
    );

    renderWithRouter({
      pathname: '/session',
      state: {
        mode: 'targeted',
        title: 'Révision chevauchement partiel',
        cardIds: [card.id],
        updateFsrs: false,
        subjectId: subject.id,
      },
    });

    expect(
      await screen.findByText('Rôle de la pompe Na+/K+ ?'),
    ).toBeInTheDocument();

    // 30s sans chrono actif
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Reprend le chrono via FloatingTimerBar pour 20s
    const user = userEvent.setup();
    const timerRegion = await screen.findByRole('region', {
      name: /chronomètre/i,
    });
    await user.click(
      within(timerRegion).getByRole('button', { name: /reprendre/i }),
    );

    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    // Termine la carte
    await user.keyboard(' ');
    expect(
      await screen.findByText('Maintien du potentiel de repos.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /carte suivante/i }));

    expect(
      await screen.findByRole('heading', { name: /session terminée/i }),
    ).toBeInTheDocument();

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      const reviewSession = sessions.find((s) => s.mode === 'review');
      expect(reviewSession).toBeDefined();
      expect(reviewSession?.durationSeconds).toBe(50);

      const activity = await db.dailyActivity.get(
        toLocalDateKey(new Date(baseMs)),
      );
      expect(activity?.studySeconds).toBe(30);
    });
  });

  test('7. Pomodoro repris en retard (T+45 min via visibilitychange) enregistre endedAt à T+25 min', async () => {
    const baseMs = new Date(2026, 4, 15, 23, 45, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    render(
      <TimerProvider>
        <TimerProbe />
      </TimerProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mode Pomodoro' }));
    await user.click(screen.getByRole('button', { name: 'Durations 25/5' }));
    await user.click(screen.getByRole('button', { name: 'Start' }));

    // Réveil 45 min plus tard (le Pomodoro s'est terminé à T+25 min)
    await act(async () => {
      vi.setSystemTime(baseMs + 45 * 60 * 1000);
      setDocumentVisibility('visible');
    });

    const expectedEndedAt = new Date(baseMs + 25 * 60 * 1000).toISOString();

    await waitFor(async () => {
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].mode).toBe('pomodoro');
      expect(sessions[0].durationSeconds).toBe(1500);
      expect(sessions[0].endedAt).toBe(expectedEndedAt);
    });
  });

  test('8. stopAndSave en erreur DB : conserve elapsedSeconds en pause et permet de réessayer ensuite', async () => {
    const baseMs = new Date(2026, 4, 15, 18, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const addSpy = vi
      .spyOn(db.studySessions, 'add')
      .mockRejectedValueOnce(new Error('DB write failed'));

    render(
      <TimerProvider>
        <TimerProbe />
      </TimerProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Start' }));

    act(() => {
      vi.advanceTimersByTime(90_000);
    });

    await user.click(screen.getByRole('button', { name: 'StopAndSave' }));

    await waitFor(() => {
      expect(screen.getByTestId('stop-error')).toHaveTextContent(
        'DB write failed',
      );
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(screen.getByTestId('elapsed')).toHaveTextContent('90');
      expect(screen.getByTestId('display')).toHaveTextContent('01:30');
      expect(screen.getByTestId('notice')).toHaveTextContent(
        "Impossible d'enregistrer la session. Votre temps est conservé, réessayez.",
      );
    });

    const persisted = JSON.parse(
      localStorage.getItem('reviso-active-timer-v1') ?? '{}',
    ) as { status?: string; accumulatedSeconds?: number };
    expect(persisted.status).toBe('paused');
    expect(persisted.accumulatedSeconds).toBe(90);
    expect(await db.studySessions.toArray()).toHaveLength(0);

    addSpy.mockRestore();

    // Nouvelle tentative après rétablissement de la DB
    await user.click(screen.getByRole('button', { name: 'StopAndSave' }));

    await waitFor(async () => {
      expect(screen.getByTestId('status')).toHaveTextContent('idle');
      expect(screen.getByTestId('display')).toHaveTextContent('00:00');
      expect(screen.getByTestId('notice')).toHaveTextContent('');
      const sessions = await db.studySessions.toArray();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].durationSeconds).toBe(90);
    });
  });

  test('9. FloatingTimerBar Terminer en erreur DB : aucune promesse non gérée et notice affichée', async () => {
    const baseMs = new Date(2026, 4, 15, 19, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const addSpy = vi
      .spyOn(db.studySessions, 'add')
      .mockRejectedValueOnce(new Error('DB write failed'));

    const unhandledRejections: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => {
      unhandledRejections.push(event.reason);
    };
    window.addEventListener('unhandledrejection', onUnhandled);

    try {
      localStorage.setItem(
        'reviso-active-timer-v1',
        JSON.stringify({
          mode: 'stopwatch',
          phase: 'work',
          status: 'running',
          subjectId: null,
          workMinutes: 25,
          breakMinutes: 5,
          accumulatedSeconds: 60,
          startedAtMs: baseMs,
          sessionStartedAtIso: new Date(baseMs - 60_000).toISOString(),
          lastNotice: null,
        }),
      );

      renderWithRouter('/');
      const timerRegion = await screen.findByRole('region', {
        name: /chronomètre/i,
      });

      const user = userEvent.setup();
      await user.click(
        within(timerRegion).getByRole('button', { name: /terminer/i }),
      );

      await waitFor(() => {
        expect(
          within(timerRegion).getByText(
            "Impossible d'enregistrer la session. Votre temps est conservé, réessayez.",
          ),
        ).toBeInTheDocument();
        expect(
          within(timerRegion).getByRole('button', { name: /reprendre/i }),
        ).toBeInTheDocument();
      });

      expect(unhandledRejections).toHaveLength(0);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      addSpy.mockRestore();
    }
  });

  test('10. checkAndAdvance en erreur DB : met à jour lastNotice avec le message d’échec au lieu de prétendre enregistré', async () => {
    const baseMs = new Date(2026, 4, 15, 20, 0, 0, 0).getTime();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(baseMs);

    const addSpy = vi
      .spyOn(db.studySessions, 'add')
      .mockRejectedValueOnce(new Error('DB write failed'));

    try {
      render(
        <TimerProvider>
          <TimerProbe />
        </TimerProvider>,
      );

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Mode Pomodoro' }));
      await user.click(screen.getByRole('button', { name: 'Durations 25/5' }));
      await user.click(screen.getByRole('button', { name: 'Start' }));

      await act(async () => {
        vi.setSystemTime(baseMs + 25 * 60 * 1000 + 1000);
        setDocumentVisibility('visible');
      });

      await waitFor(() => {
        expect(screen.getByTestId('phase')).toHaveTextContent('break');
        expect(screen.getByTestId('status')).toHaveTextContent('paused');
        expect(screen.getByTestId('notice')).toHaveTextContent(
          "Cycle Pomodoro terminé, mais l'enregistrement local a échoué.",
        );
      });
    } finally {
      addSpy.mockRestore();
    }
  });
});
