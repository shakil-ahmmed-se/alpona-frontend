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
  const unusablePlaceholder = /cdn\.alpona\.example/i.test(src);

  if (failed || !src || unusablePlaceholder) {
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
    <div className="bo-card space-y-3 px-6 py-16 text-center">
      <h3 className="font-display text-3xl font-semibold text-primary">{title}</h3>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-secondary">{body}</p>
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
      className="flex flex-wrap items-center justify-between gap-4 border border-error-line bg-error-soft p-5"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-error">{title}</p>
          <p className="text-xs leading-relaxed text-error">{body}</p>
        </div>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-secondary btn-sm">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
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
    <div className="bo-card mx-auto my-12 max-w-lg space-y-4 p-8 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center border border-line bg-surface text-secondary">
        <Lock className="h-5 w-5" aria-hidden="true" />
      </div>
      <h1 className="font-sans text-xl font-semibold text-primary">{title}</h1>
      <p className="text-sm leading-relaxed text-secondary">{body}</p>
      <div className="pt-2">
        <button type="button" onClick={onAction} className="btn btn-primary">
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
