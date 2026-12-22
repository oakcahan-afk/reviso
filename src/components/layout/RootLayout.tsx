import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { TimerProvider } from '../../contexts/TimerContext';
import { ErrorBoundary } from '../common/ErrorBoundary';

export function RootLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [resetCounter, setResetCounter] = useState(0);

  const handleGoHome = () => {
    if (location.pathname === '/' && !location.search) {
      setResetCounter((count) => count + 1);
      return;
    }
    void navigate('/');
  };

  return (
    <TimerProvider>
      <ErrorBoundary
        resetKey={`${location.pathname}${location.search}:${location.key}:${resetCounter}`}
        onGoHome={handleGoHome}
      >
        <Outlet />
      </ErrorBoundary>
    </TimerProvider>
  );
}
