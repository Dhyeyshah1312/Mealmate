import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorPanel } from './pages/RouteError';

/**
 * Last-resort boundary around the whole app (providers included). Route-level errors are
 * handled by the router's errorElement (RouteError), which keeps the navigation visible.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Unhandled error', error, info.componentStack);
  }

  render() {
    if (this.state.error) return <ErrorPanel error={this.state.error} />;
    return this.props.children;
  }
}
