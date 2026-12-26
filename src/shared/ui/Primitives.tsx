/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, type CSSProperties, type ReactNode } from 'react';
import { AlertCircle, Lock, RefreshCw, Shirt } from 'lucide-react';

export function ProductImageFrame({
  src,
  alt,
  colorHex,
  className = '',
  style,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority,
}: {
  src: string;
  alt: string;
  colorHex?: string;
  className?: string;
  style?: CSSProperties;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        style={style}
        className={`flex flex-col items-center justify-center bg-stone-100 text-stone-500 p-6 ${className}`}
      >
        <Shirt className="w-8 h-8 mb-2" style={colorHex ? { color: colorHex } : undefined} />
        <span className="text-xs text-center text-stone-500 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={style}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

export function ProductCardSkeleton() {
  return (
    <div
      className="animate-pulse"
      aria-hidden="true"
    >
      <div className="aspect-[3/4] bg-stone-200/80" />
      <div className="pt-3.5 space-y-2">
        <div className="h-2.5 w-20 bg-stone-200 rounded-sm" />
        <div className="h-4 w-4/5 bg-stone-200 rounded-sm" />
        <div className="h-4 w-24 bg-stone-200 rounded-sm" />
      </div>
    </div>
  );
}

export function CatalogSkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4"
      aria-busy="true"
      aria-label="Loading products"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="animate-pulse">
          <div className="aspect-[3/4] bg-stone-200/80" />
          <div className="pt-3.5 space-y-2">
            <div className="h-2.5 w-20 bg-stone-200 rounded-sm" />
            <div className="h-4 w-4/5 bg-stone-200 rounded-sm" />
            <div className="h-4 w-24 bg-stone-200 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-ink/10 bg-white/70 px-6 py-16 text-center space-y-3">
      <h3 className="font-display text-3xl font-semibold text-ink">{title}</h3>
      <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">{body}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  title,
  body,
  onRetry,
  retryLabel = 'Try Again',
}: {
  title: string;
  body: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="bg-rose-50/80 border border-rose-200 p-5 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-rose-900">{title}</p>
          <p className="text-xs text-rose-700">{body}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-800 bg-white border border-rose-300 hover:border-rose-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function Forbidden403View({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="max-w-lg mx-auto my-12 bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4">
      <div className="w-10 h-10 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center mx-auto">
        <Lock className="w-5 h-5" />
      </div>
      <h1 className="text-xl font-semibold text-stone-900">{title}</h1>
      <p className="text-sm text-stone-600 leading-relaxed">{body}</p>
      <div className="pt-2">
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
