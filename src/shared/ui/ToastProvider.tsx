/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Auto-dismiss delay in ms. Pass 0 to keep the toast until dismissed. */
  duration?: number;
  /** Optional leading icon (for example a provider brand mark). */
  icon?: ReactNode;
}

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
  duration: number;
  icon?: ReactNode;
}

interface ToastContextValue {
  toast: (input: string | ToastOptions, tone?: ToastTone) => number;
  dismissToast: (id: number) => void;
}

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 5000,
  info: 5000,
  warning: 6000,
  error: 7000,
};

const MAX_VISIBLE = 4;

const TONE_STYLES: Record<
  ToastTone,
  { card: string; iconWrap: string; accent: string; role: 'alert' | 'status' }
> = {
  success: {
    card: 'border-success-line',
    iconWrap: 'bg-success-soft text-success',
    accent: 'bg-success',
    role: 'status',
  },
  error: {
    card: 'border-error-line',
    iconWrap: 'bg-error-soft text-error',
    accent: 'bg-error',
    role: 'alert',
  },
  warning: {
    card: 'border-warning-line',
    iconWrap: 'bg-warning-soft text-warning',
    accent: 'bg-warning',
    role: 'status',
  },
  info: {
    card: 'border-info-line',
    iconWrap: 'bg-info-soft text-info',
    accent: 'bg-info',
    role: 'status',
  },
};

const DEFAULT_ICONS: Record<ToastTone, ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
  error: <AlertCircle className="h-4 w-4" aria-hidden="true" />,
  warning: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
  info: <Info className="h-4 w-4" aria-hidden="true" />,
};

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastCard({
  item,
  dismissLabel,
  onDismiss,
}: {
  item: ToastItem;
  dismissLabel: string;
  onDismiss: (id: number) => void;
}) {
  const styles = TONE_STYLES[item.tone];

  useEffect(() => {
    if (item.duration <= 0) return;
    const timer = window.setTimeout(() => onDismiss(item.id), item.duration);
    return () => window.clearTimeout(timer);
  }, [item.duration, item.id, onDismiss]);

  return (
    <div
      role={styles.role}
      className={`toast-enter pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border ${styles.card} bg-canvas p-3.5 pr-11 shadow-[0_22px_48px_-22px_rgba(36,36,36,0.38)]`}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${styles.accent}`} aria-hidden="true" />
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${styles.iconWrap}`}
        aria-hidden="true"
      >
        {item.icon ?? DEFAULT_ICONS[item.tone]}
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[13px] font-semibold leading-5 text-primary">{item.title}</p>
        {item.description && (
          <p className="break-words text-xs leading-relaxed text-secondary">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label={dismissLabel}
        className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { dict } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((input: string | ToastOptions, toneArg?: ToastTone) => {
    const options: ToastOptions = typeof input === 'string' ? { title: input } : input;
    const tone: ToastTone = options.tone ?? toneArg ?? 'info';
    const duration = options.duration ?? DEFAULT_DURATION[tone];
    const id = ++nextIdRef.current;
    setItems((prev) =>
      [
        ...prev,
        {
          id,
          title: options.title,
          description: options.description,
          tone,
          duration,
          icon: options.icon,
        },
      ].slice(-MAX_VISIBLE),
    );
    return id;
  }, []);

  const value = useMemo(() => ({ toast, dismissToast }), [toast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 top-4 z-[130] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2.5 print:hidden sm:right-5 sm:top-5"
      >
        {items.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            dismissLabel={dict.actions.dismiss}
            onDismiss={dismissToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}
