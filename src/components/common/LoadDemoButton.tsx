import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { loadDemoData } from '../../db/demo';
import { useNodeIndex } from '../../hooks/useNodeIndex';

export function LoadDemoButton() {
  const index = useNodeIndex();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  if (!index || index.byId.size > 0) {
    return null;
  }

  const handleClick = async () => {
    setLoading(true);
    setError(null);
    try {
      await loadDemoData();
    } catch {
      if (mountedRef.current) {
        setError("Impossible de charger l'exemple.");
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
      >
        <Sparkles className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
        {loading ? 'Chargement…' : 'Charger un exemple'}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
