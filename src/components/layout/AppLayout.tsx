import { Outlet } from 'react-router';
import { FloatingTimerBar } from '../timer/FloatingTimerBar';
import { BottomBar } from './BottomBar';
import { IosInstallHint } from './IosInstallHint';
import { OfflineBadge } from './OfflineBadge';
import { Sidebar } from './Sidebar';
import { UpdateBanner } from './UpdateBanner';
import { useThemeSync } from './theme';

export function AppLayout() {
  useThemeSync();

  return (
    <div className="min-h-dvh flex bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar />
      <main className="flex-1 min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 space-y-4">
          <UpdateBanner />
          <OfflineBadge />
          <IosInstallHint />
          <FloatingTimerBar />
          <Outlet />
        </div>
      </main>
      <BottomBar />
    </div>
  );
}
