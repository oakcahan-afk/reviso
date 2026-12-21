import { Outlet } from 'react-router';
import { TimerProvider } from '../../contexts/TimerContext';

export function RootLayout() {
  return (
    <TimerProvider>
      <Outlet />
    </TimerProvider>
  );
}
