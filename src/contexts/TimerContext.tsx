import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { recordTimerSession } from '../db/timerSessions';
import {
  TimerContext,
  clampBreakMinutes,
  clampWorkMinutes,
  computeDisplaySeconds,
  computeElapsedSeconds,
  readPersistedTimerState,
  writePersistedTimerState,
  type TimerContextValue,
  type TimerMode,
  type TimerPersistedState,
  type TimerPhase,
  type TimerStatus,
} from './timerTypes';

export type { TimerContextValue, TimerMode, TimerPhase, TimerStatus };

export function TimerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TimerPersistedState>(() =>
    readPersistedTimerState(),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const stateRef = useRef<TimerPersistedState>(state);
  const completingRef = useRef<boolean>(false);
  const savingRef = useRef<boolean>(false);

  const commitState = useCallback((next: TimerPersistedState) => {
    stateRef.current = next;
    setState(next);
    writePersistedTimerState(next);
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const checkAndAdvance = useCallback(() => {
    const current = stateRef.current;
    if (current.status !== 'running' || savingRef.current) {
      return;
    }

    const currentNow = Date.now();
    setNowMs(currentNow);

    if (current.mode !== 'pomodoro') {
      return;
    }

    const elapsed = computeElapsedSeconds(current, currentNow);
    if (current.phase === 'work') {
      const targetSeconds = current.workMinutes * 60;
      if (elapsed < targetSeconds || completingRef.current) {
        return;
      }

      completingRef.current = true;
      const remainingWorkSeconds = Math.max(
        0,
        targetSeconds - current.accumulatedSeconds,
      );
      const completedAtMs =
        current.startedAtMs !== null
          ? Math.min(
              currentNow,
              current.startedAtMs + remainingWorkSeconds * 1000,
            )
          : currentNow;
      const startedAt =
        current.sessionStartedAtIso ??
        new Date(completedAtMs - targetSeconds * 1000).toISOString();
      const endedAt = new Date(completedAtMs).toISOString();
      const pendingNotice = 'Cycle Pomodoro terminé — pause prête.';
      const savedNotice = `Cycle Pomodoro terminé (${current.workMinutes} min enregistrées) — pause prête.`;
      const errorNotice =
        "Cycle Pomodoro terminé, mais l'enregistrement local a échoué.";
      const nextState: TimerPersistedState = {
        ...current,
        phase: 'break',
        status: 'paused',
        accumulatedSeconds: 0,
        startedAtMs: null,
        sessionStartedAtIso: null,
        lastNotice: pendingNotice,
      };
      commitState(nextState);

      void recordTimerSession({
        subjectId: current.subjectId ?? undefined,
        mode: 'pomodoro',
        durationSeconds: targetSeconds,
        startedAt,
        endedAt,
      })
        .then(() => {
          const latest = stateRef.current;
          if (latest.lastNotice === pendingNotice) {
            commitState({
              ...latest,
              lastNotice: savedNotice,
            });
          }
        })
        .catch(() => {
          const latest = stateRef.current;
          commitState({
            ...latest,
            lastNotice: errorNotice,
          });
        })
        .finally(() => {
          completingRef.current = false;
        });
      return;
    }

    // phase === 'break' : aucune écriture dans studySessions ni dailyActivity
    const breakTarget = current.breakMinutes * 60;
    if (elapsed >= breakTarget) {
      commitState({
        ...current,
        phase: 'work',
        status: 'idle',
        accumulatedSeconds: 0,
        startedAtMs: null,
        sessionStartedAtIso: null,
        lastNotice: 'Pause terminée — prêt pour un nouveau cycle.',
      });
    }
  }, [commitState]);

  useEffect(() => {
    if (state.status !== 'running') {
      return;
    }

    checkAndAdvance();

    const intervalId = window.setInterval(() => {
      checkAndAdvance();
    }, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkAndAdvance();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [state.status, checkAndAdvance]);

  const setMode = useCallback(
    (mode: TimerMode) => {
      const current = stateRef.current;
      if (
        current.status === 'running' ||
        (current.status === 'paused' && current.phase === 'work')
      ) {
        return;
      }
      setNowMs(Date.now());
      commitState({
        ...current,
        mode,
        phase: 'work',
        status: 'idle',
        accumulatedSeconds: 0,
        startedAtMs: null,
        sessionStartedAtIso: null,
        lastNotice: null,
      });
    },
    [commitState],
  );

  const setSubjectId = useCallback(
    (subjectId: string | null) => {
      const current = stateRef.current;
      const normalized =
        subjectId !== null && subjectId.length > 0 ? subjectId : null;
      if (current.subjectId === normalized) return;
      commitState({
        ...current,
        subjectId: normalized,
      });
    },
    [commitState],
  );

  const setPomodoroDurations = useCallback(
    (workMinutes: number, breakMinutes: number) => {
      const current = stateRef.current;
      commitState({
        ...current,
        workMinutes: clampWorkMinutes(workMinutes),
        breakMinutes: clampBreakMinutes(breakMinutes),
      });
    },
    [commitState],
  );

  const start = useCallback(() => {
    const current = stateRef.current;
    if (current.status === 'running') return;
    const currentNow = Date.now();
    setNowMs(currentNow);
    const nextPhase: TimerPhase =
      current.mode === 'stopwatch' ? 'work' : current.phase;
    commitState({
      ...current,
      phase: nextPhase,
      status: 'running',
      accumulatedSeconds:
        current.status === 'idle' ? 0 : current.accumulatedSeconds,
      startedAtMs: currentNow,
      sessionStartedAtIso:
        current.sessionStartedAtIso ?? new Date(currentNow).toISOString(),
      lastNotice: null,
    });
  }, [commitState]);

  const pause = useCallback(() => {
    const current = stateRef.current;
    if (current.status !== 'running') return;
    const currentNow = Date.now();
    setNowMs(currentNow);
    const elapsed = computeElapsedSeconds(current, currentNow);
    commitState({
      ...current,
      status: 'paused',
      accumulatedSeconds: elapsed,
      startedAtMs: null,
    });
  }, [commitState]);

  const resume = useCallback(() => {
    const current = stateRef.current;
    if (current.status !== 'paused') return;
    const currentNow = Date.now();
    setNowMs(currentNow);
    commitState({
      ...current,
      status: 'running',
      startedAtMs: currentNow,
      sessionStartedAtIso:
        current.sessionStartedAtIso ?? new Date(currentNow).toISOString(),
      lastNotice: null,
    });
  }, [commitState]);

  const stopAndSave = useCallback(async () => {
    const current = stateRef.current;
    if (current.status === 'idle' || savingRef.current) return;

    savingRef.current = true;
    const currentNow = Date.now();
    setNowMs(currentNow);
    const elapsed = computeElapsedSeconds(current, currentNow);

    const shouldRecord = current.phase === 'work' && elapsed >= 5;
    const startedAt =
      current.sessionStartedAtIso ??
      new Date(currentNow - elapsed * 1000).toISOString();
    const endedAt = new Date(currentNow).toISOString();

    try {
      if (shouldRecord) {
        await recordTimerSession({
          subjectId: current.subjectId ?? undefined,
          mode: current.mode,
          durationSeconds: elapsed,
          startedAt,
          endedAt,
        });
      }

      commitState({
        ...current,
        phase: 'work',
        status: 'idle',
        accumulatedSeconds: 0,
        startedAtMs: null,
        sessionStartedAtIso: null,
        lastNotice: null,
      });
    } catch (error) {
      commitState({
        ...current,
        status: 'paused',
        accumulatedSeconds: elapsed,
        startedAtMs: null,
        sessionStartedAtIso: startedAt,
        lastNotice:
          "Impossible d'enregistrer la session. Votre temps est conservé, réessayez.",
      });
      throw error;
    } finally {
      savingRef.current = false;
    }
  }, [commitState]);

  const resetDiscard = useCallback(() => {
    const current = stateRef.current;
    setNowMs(Date.now());
    commitState({
      ...current,
      phase: 'work',
      status: 'idle',
      accumulatedSeconds: 0,
      startedAtMs: null,
      sessionStartedAtIso: null,
      lastNotice: null,
    });
  }, [commitState]);

  const startBreak = useCallback(() => {
    const current = stateRef.current;
    const currentNow = Date.now();
    setNowMs(currentNow);
    commitState({
      ...current,
      mode: 'pomodoro',
      phase: 'break',
      status: 'running',
      accumulatedSeconds: 0,
      startedAtMs: currentNow,
      sessionStartedAtIso: new Date(currentNow).toISOString(),
      lastNotice: null,
    });
  }, [commitState]);

  const skipBreak = useCallback(() => {
    const current = stateRef.current;
    setNowMs(Date.now());
    commitState({
      ...current,
      phase: 'work',
      status: 'idle',
      accumulatedSeconds: 0,
      startedAtMs: null,
      sessionStartedAtIso: null,
      lastNotice: null,
    });
  }, [commitState]);

  const dismissNotice = useCallback(() => {
    const current = stateRef.current;
    if (current.lastNotice === null) return;
    commitState({
      ...current,
      lastNotice: null,
    });
  }, [commitState]);

  const elapsedSeconds = computeElapsedSeconds(state, nowMs);
  const displaySeconds = computeDisplaySeconds(state, elapsedSeconds);

  const value = useMemo<TimerContextValue>(
    () => ({
      ...state,
      elapsedSeconds,
      displaySeconds,
      setMode,
      setSubjectId,
      setPomodoroDurations,
      start,
      pause,
      resume,
      stopAndSave,
      resetDiscard,
      startBreak,
      skipBreak,
      dismissNotice,
    }),
    [
      state,
      elapsedSeconds,
      displaySeconds,
      setMode,
      setSubjectId,
      setPomodoroDurations,
      start,
      pause,
      resume,
      stopAndSave,
      resetDiscard,
      startBreak,
      skipBreak,
      dismissNotice,
    ],
  );

  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}
