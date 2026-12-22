import { Outlet } from 'react-router';
import { TimerProvider } from '../../contexts/TimerContext';
import { ErrorBoundary } from '../common/ErrorBoundary';

export function RootLayout() {
  return (
    <TimerProvider>
      <ErrorBoundary>
        <Outlet />
      </ErrorBoundary>
    </TimerProvider>
  );
}
