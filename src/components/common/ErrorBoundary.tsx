import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  onReload?: () => void;
  onGoHome?: () => void;
  resetKey?: string;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  prevResetKey: string | undefined;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    prevResetKey: this.props.resetKey,
  };

  private hashChangeHandler: (() => void) | null = null;
  private hashResetTimer: number | null = null;

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey !== state.prevResetKey) {
      return {
        prevResetKey: props.resetKey,
        ...(state.hasError ? { hasError: false } : {}),
      };
    }
    return null;
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // L'erreur est déjà interceptée par getDerivedStateFromError pour afficher l'écran de secours.
  }

  componentWillUnmount(): void {
    this.clearPendingHashReset();
  }

  private clearPendingHashReset() {
    if (this.hashChangeHandler && typeof window !== 'undefined') {
      window.removeEventListener('hashchange', this.hashChangeHandler);
    }
    this.hashChangeHandler = null;
    if (this.hashResetTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.hashResetTimer);
    }
    this.hashResetTimer = null;
  }

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleGoHome = () => {
    if (this.props.onGoHome) {
      this.props.onGoHome();
      if (this.props.resetKey === undefined) {
        this.setState({ hasError: false });
      }
      return;
    }

    if (typeof window !== 'undefined') {
      const targetHash = '#/';
      const hashChanged = window.location.hash !== targetHash;
      window.location.hash = targetHash;

      if (!hashChanged) {
        this.setState({ hasError: false });
        return;
      }

      this.clearPendingHashReset();
      const completeReset = () => {
        this.clearPendingHashReset();
        this.setState({ hasError: false });
      };
      this.hashChangeHandler = completeReset;
      window.addEventListener('hashchange', completeReset, { once: true });
      this.hashResetTimer = window.setTimeout(completeReset, 100);
      return;
    }

    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-neutral-50 px-4 py-8 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
          <div
            role="alert"
            className="w-full max-w-md space-y-5 rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-base font-semibold tracking-tight">
                  Une erreur inattendue est survenue
                </h1>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  Vos données locales restent intactes sur cet appareil.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Recharger l&apos;application
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Retour à l&apos;accueil
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
