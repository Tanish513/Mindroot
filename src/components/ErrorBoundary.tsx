import { Component, type ReactNode, type ErrorInfo } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React boundary error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[400px] flex items-center justify-center p-6 bg-bg text-text">
          <div className="bg-surface p-7 rounded-2xl border border-border shadow-sm max-w-md w-full text-center">
            <div className="w-12 h-12 rounded-xl bg-danger/10 text-danger flex items-center justify-center mx-auto mb-3 border border-danger/20">
              <span className="material-symbols-outlined text-2xl">warning</span>
            </div>
            <h2 className="text-lg font-bold text-text mb-1">Something went wrong</h2>
            <p className="text-xs text-muted mb-5 font-normal leading-relaxed">
              {this.state.error?.message || 'A temporary error occurred while rendering this page.'}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="w-full min-h-[44px] py-2.5 px-4 bg-primary hover:bg-primary-hover text-on-primary font-bold text-xs rounded-xl transition-all shadow-xs active:scale-98 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
