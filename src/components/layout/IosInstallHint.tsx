import { useState } from 'react';
import { X } from 'lucide-react';
import { shouldShowIosInstallHint } from '../../lib/platform';

export const IOS_HINT_DISMISSED_KEY = 'reviso-ios-hint-dismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(navWithStandalone.standalone) ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
  );
}

export function IosInstallHint() {
  const [dismissed, setDismissed] = useState(readDismissed);

  const visible = shouldShowIosInstallHint({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    maxTouchPoints:
      typeof navigator !== 'undefined' ? (navigator.maxTouchPoints ?? 0) : 0,
    standalone: isStandaloneMode(),
    dismissed,
  });

  if (!visible) {
    return null;
  }

  const handleDismiss = () => {
    try {
      localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage errors in restricted environments.
    }
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="Conseil d'installation iOS"
      className="flex items-start justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
    >
      <p className="leading-relaxed">
        Sur iPhone/iPad, installe Reviso pour protéger tes données : touche
        Partager puis « Sur l&apos;écran d&apos;accueil ».
      </p>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Fermer le conseil d'installation"
        className="shrink-0 rounded-lg p-1 text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
