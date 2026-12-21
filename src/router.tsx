import type { RouteObject } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { RootLayout } from './components/layout/RootLayout';
import { CreateSharePage } from './pages/CreateSharePage';
import { DashboardPage } from './pages/DashboardPage';
import { ExamSessionPage } from './pages/ExamSessionPage';
import { ProgramPage } from './pages/ProgramPage';
import { StudySessionPage } from './pages/StudySession';
import { ToolsPage } from './pages/ToolsPage';
import { TrainingPage } from './pages/TrainingPage';

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'programme', element: <ProgramPage /> },
          { path: 'programme/:nodeId', element: <ProgramPage /> },
          { path: 'entrainement', element: <TrainingPage /> },
          { path: 'creer', element: <CreateSharePage /> },
          { path: 'outils', element: <ToolsPage /> },
        ],
      },
      {
        path: 'session',
        element: <StudySessionPage />,
      },
      {
        path: 'examen',
        element: <ExamSessionPage />,
      },
    ],
  },
];
