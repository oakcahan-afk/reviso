import { lazy } from 'react';

export const DashboardPage = lazy(() =>
  import('./DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
export const ProgramPage = lazy(() =>
  import('./ProgramPage').then((m) => ({ default: m.ProgramPage })),
);
export const TrainingPage = lazy(() =>
  import('./TrainingPage').then((m) => ({ default: m.TrainingPage })),
);
export const CreateSharePage = lazy(() =>
  import('./CreateSharePage').then((m) => ({
    default: m.CreateSharePage,
  })),
);
export const ToolsPage = lazy(() =>
  import('./ToolsPage').then((m) => ({ default: m.ToolsPage })),
);
export const StudySessionPage = lazy(() =>
  import('./StudySession').then((m) => ({
    default: m.StudySessionPage,
  })),
);
export const ExamSessionPage = lazy(() =>
  import('./ExamSessionPage').then((m) => ({
    default: m.ExamSessionPage,
  })),
);

export function PageLoadingFallback() {
  return (
    <div
      role="status"
      className="flex min-h-[40dvh] items-center justify-center text-sm text-neutral-500 dark:text-neutral-400"
    >
      Chargement…
    </div>
  );
}
