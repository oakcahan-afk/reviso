import { LoadDemoButton } from '../components/common/LoadDemoButton';
import { useNodeIndex } from '../hooks/useNodeIndex';

export function DashboardPage() {
  const index = useNodeIndex();

  if (!index) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
        Accueil
      </h1>

      {index.byId.size === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 dark:border-neutral-700 dark:bg-neutral-900/40">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Votre programme est vide. Chargez un exemple pour explorer Reviso ou
            créez votre première année dans Programme.
          </p>
          <LoadDemoButton />
        </div>
      ) : (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Le tableau de bord arrive en Phase 4
        </p>
      )}
    </section>
  );
}
