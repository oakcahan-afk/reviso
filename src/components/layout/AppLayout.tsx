import { Outlet } from 'react-router';
import { BottomBar } from './BottomBar';
import { Sidebar } from './Sidebar';
import { useThemeSync } from './theme';

export function AppLayout() {
  useThemeSync();

  return (
    <div className="min-h-screen flex bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar />
      <main className="flex-1 min-w-0 pb-20 lg:pb-0">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </div>
      </main>
      <BottomBar />
    </div>
  );
}
