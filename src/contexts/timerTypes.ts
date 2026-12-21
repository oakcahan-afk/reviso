import { createContext, useContext } from 'react';

export type TimerMode = 'stopwatch' | 'pomodoro';
export type TimerPhase = 'work' | 'break';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface TimerPersistedState {
  mode: TimerMode;
  phase: TimerPhase;
  status: TimerStatus;
  subjectId: string | null;
  workMinutes: number;
  breakMinutes: number;
  accumulatedSeconds: number;
  startedAtMs: number | null;
  sessionStartedAtIso: string | null;
  lastNotice: string | null;
}

export interface TimerContextValue {
  mode: TimerMode;
  phase: TimerPhase;
  status: TimerStatus;
  subjectId: string | null;
  workMinutes: number;
  breakMinutes: number;
  accumulatedSeconds: number;
  startedAtMs: number | null;
  sessionStartedAtIso: string | null;
  lastNotice: string | null;
  elapsedSeconds: number;
  displaySeconds: number;
  setMode: (mode: TimerMode) => void;
  setSubjectId: (subjectId: string | null) => void;
  setPomodoroDurations: (workMinutes: number, breakMinutes: number) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  stopAndSave: () => Promise<void>;
  resetDiscard: () => void;
  startBreak: () => void;
  skipBreak: () => void;
  dismissNotice: () => void;
}

export const TIMER_STORAGE_KEY = 'reviso-active-timer-v1';
export const DEFAULT_WORK_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES = 5;

export const DEFAULT_TIMER_STATE: TimerPersistedState = {
  mode: 'stopwatch',
  phase: 'work',
  status: 'idle',
  subjectId: null,
  workMinutes: DEFAULT_WORK_MINUTES,
  breakMinutes: DEFAULT_BREAK_MINUTES,
  accumulatedSeconds: 0,
  startedAtMs: null,
  sessionStartedAtIso: null,
  lastNotice: null,
};

export function clampWorkMinutes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WORK_MINUTES;
  return Math.min(120, Math.max(1, Math.round(value)));
}

export function clampBreakMinutes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BREAK_MINUTES;
  return Math.min(60, Math.max(1, Math.round(value)));
}

export function formatClockMmSs(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds)
    ? Math.max(0, Math.floor(totalSeconds))
    : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeElapsedSeconds(
  state: TimerPersistedState,
  nowMs: number,
): number {
  const base = Math.max(0, Math.floor(state.accumulatedSeconds));
  if (state.status !== 'running' || state.startedAtMs === null) {
    return base;
  }
  const delta = Math.max(0, Math.floor((nowMs - state.startedAtMs) / 1000));
  return base + delta;
}

export function computeDisplaySeconds(
  state: TimerPersistedState,
  elapsedSeconds: number,
): number {
  if (state.mode === 'stopwatch') {
    return elapsedSeconds;
  }
  const targetSeconds =
    (state.phase === 'work' ? state.workMinutes : state.breakMinutes) * 60;
  return Math.max(0, targetSeconds - elapsedSeconds);
}

export function readPersistedTimerState(): TimerPersistedState {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return DEFAULT_TIMER_STATE;
    const parsed = JSON.parse(raw) as Partial<Record<keyof TimerPersistedState, unknown>>;
    if (typeof parsed !== 'object' || parsed === null) {
      return DEFAULT_TIMER_STATE;
    }

    const mode: TimerMode =
      parsed.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
    const phase: TimerPhase = parsed.phase === 'break' ? 'break' : 'work';
    const rawStatus: TimerStatus =
      parsed.status === 'running' || parsed.status === 'paused'
        ? parsed.status
        : 'idle';
    const subjectId =
      typeof parsed.subjectId === 'string' && parsed.subjectId.length > 0
        ? parsed.subjectId
        : null;
    const workMinutes = clampWorkMinutes(
      typeof parsed.workMinutes === 'number'
        ? parsed.workMinutes
        : DEFAULT_WORK_MINUTES,
    );
    const breakMinutes = clampBreakMinutes(
      typeof parsed.breakMinutes === 'number'
        ? parsed.breakMinutes
        : DEFAULT_BREAK_MINUTES,
    );
    const accumulatedSeconds =
      typeof parsed.accumulatedSeconds === 'number' &&
      Number.isFinite(parsed.accumulatedSeconds) &&
      parsed.accumulatedSeconds >= 0
        ? Math.floor(parsed.accumulatedSeconds)
        : 0;
    const startedAtMs =
      rawStatus === 'running' &&
      typeof parsed.startedAtMs === 'number' &&
      Number.isFinite(parsed.startedAtMs)
        ? parsed.startedAtMs
        : null;
    const status: TimerStatus =
      rawStatus === 'running' && startedAtMs === null
        ? accumulatedSeconds > 0
          ? 'paused'
          : 'idle'
        : rawStatus;
    const sessionStartedAtIso =
      typeof parsed.sessionStartedAtIso === 'string' &&
      parsed.sessionStartedAtIso.length > 0
        ? parsed.sessionStartedAtIso
        : null;
    const lastNotice =
      typeof parsed.lastNotice === 'string' && parsed.lastNotice.length > 0
        ? parsed.lastNotice
        : null;

    return {
      mode,
      phase,
      status,
      subjectId,
      workMinutes,
      breakMinutes,
      accumulatedSeconds,
      startedAtMs,
      sessionStartedAtIso,
      lastNotice,
    };
  } catch {
    return DEFAULT_TIMER_STATE;
  }
}

export function writePersistedTimerState(state: TimerPersistedState): void {
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export const TimerContext = createContext<TimerContextValue | null>(null);

export function useTimer(): TimerContextValue {
  const ctx = useContext(TimerContext);
  if (!ctx) {
    throw new Error('useTimer doit être utilisé à l’intérieur d’un TimerProvider.');
  }
  return ctx;
}
