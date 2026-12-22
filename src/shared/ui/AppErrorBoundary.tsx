/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface AppErrorBoundaryProps {
  title: string;
  body: string;
  reloadLabel: string;
  homeLabel: string;
  onResetHome: () => void;
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error.message, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="max-w-lg mx-auto my-12 bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4"
      >
        <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h1 className="text-xl font-semibold text-stone-900">{this.props.title}</h1>
        <p className="text-sm text-stone-600 leading-relaxed">{this.props.body}</p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{this.props.reloadLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onResetHome();
            }}
            className="px-4 py-2 text-sm font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
          >
            {this.props.homeLabel}
          </button>
        </div>
      </div>
    );
  }
}
