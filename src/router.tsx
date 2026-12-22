import { Suspense, type ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { RootLayout } from './components/layout/RootLayout';
import {
  CreateSharePage,
  DashboardPage,
  ExamSessionPage,
  PageLoadingFallback,
  ProgramPage,
  StudySessionPage,
  ToolsPage,
  TrainingPage,
} from './pages/lazyPages';

function withSuspense(node: ReactNode) {
  return <Suspense fallback={<PageLoadingFallback />}>{node}</Suspense>;
}

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: withSuspense(<DashboardPage />) },
          { path: 'programme', element: withSuspense(<ProgramPage />) },
          {
            path: 'programme/:nodeId',
            element: withSuspense(<ProgramPage />),
          },
          { path: 'entrainement', element: withSuspense(<TrainingPage />) },
          { path: 'creer', element: withSuspense(<CreateSharePage />) },
          { path: 'outils', element: withSuspense(<ToolsPage />) },
        ],
      },
      {
        path: 'session',
        element: withSuspense(<StudySessionPage />),
      },
      {
        path: 'examen',
        element: withSuspense(<ExamSessionPage />),
      },
    ],
  },
];
