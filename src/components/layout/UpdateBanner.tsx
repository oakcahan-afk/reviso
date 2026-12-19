import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const [dbOutdated, setDbOutdated] = useState(false);

  useEffect(() => {
    const onDbOutdated = () => setDbOutdated(true);
    window.addEventListener('reviso:db-outdated', onDbOutdated);
    return () => {
      window.removeEventListener('reviso:db-outdated', onDbOutdated);
    };
  }, []);

  if (!needRefresh && !dbOutdated) {
    return null;
  }

  const handleReload = () => {
    if (dbOutdated) {
      window.location.reload();
      return;
    }
    void updateServiceWorker(true);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-900 px-4 py-3 text-sm text-white shadow-sm dark:border-neutral-700 dark:bg-neutral-100 dark:text-neutral-900"
    >
      <div className="flex items-center gap-2 font-medium">
        <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Nouvelle version disponible</span>
      </div>
      <button
        type="button"
        onClick={handleReload}
        className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-200 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
      >
        Recharger
      </button>
    </div>
  );
}
