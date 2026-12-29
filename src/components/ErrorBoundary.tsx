import { AlertTriangleIcon, RotateCcwIcon } from './Icons';
import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage?: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || undefined,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  private handleGoHome = () => {
    window.location.href = window.location.pathname;
  };

  public render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary" role="alert">
          <div className="error-boundary-card">
            <div className="error-boundary-icon" aria-hidden="true">
              <AlertTriangleIcon />
            </div>
            <h1 className="error-boundary-title">Something went wrong</h1>
            <p className="error-boundary-copy">
              Magnify ran into an unexpected error. Try reloading the page or
              heading back to the course catalog.
            </p>
            {this.state.errorMessage && (
              <details className="error-boundary-details">
                <summary>Error details</summary>
                <pre>{this.state.errorMessage}</pre>
              </details>
            )}
            <div className="error-boundary-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => window.location.reload()}
              >
                <RotateCcwIcon />
                <span>Reload Page</span>
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={this.handleGoHome}
              >
                Go Home
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
