/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ArrowRight, Tag } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { getFlashSaleCountdown } from './seoAndGrowthHelpers';

interface FlashSaleStripProps {
  onShopOffers: () => void;
}

interface FlashSale {
  id: string;
  titleEn: string;
  titleBn: string;
  discountPercent: number;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

function getNextMidnightEndMs(): number {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (end.getTime() <= now.getTime() + 60_000) {
    end.setDate(end.getDate() + 1);
  }
  return end.getTime();
}

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '/api/v1';

export function FlashSaleStrip({ onShopOffers }: FlashSaleStripProps) {
  const { locale, dict, formatCount } = useI18n();
  const [sale, setSale] = useState<FlashSale | null>(null);
  const [loading, setLoading] = useState(true);
  const [endMs, setEndMs] = useState<number>(() => getNextMidnightEndMs());
  const [countdown, setCountdown] = useState(() => getFlashSaleCountdown(endMs));

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/flash-sales/active`);
        if (!res.ok) throw new Error('fetch failed');
        const rows = await res.json();
        if (cancelled) return;
        if (Array.isArray(rows) && rows.length > 0) {
          const s = rows[0] as FlashSale;
          setSale(s);
          const e = new Date(s.endsAt).getTime();
          if (Number.isFinite(e)) setEndMs(e);
        }
      } catch {
        // Keep the editorial fallback offer when the flash-sale endpoint is unavailable.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getFlashSaleCountdown(endMs));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endMs]);

  if (countdown.expired) return null;
  if (loading) return null;

  const title = sale ? (locale === 'bn' ? sale.titleBn : sale.titleEn) : dict.storefront.flashFallbackTitle;
  const body = sale
    ? dict.storefront.flashExtraOff.replace('{percent}', formatCount(sale.discountPercent))
    : dict.storefront.flashFallbackBody;

  const countdownUnits = [
    { value: countdown.hours, label: dict.storefront.flashHours },
    { value: countdown.minutes, label: dict.storefront.flashMinutes },
    { value: countdown.seconds, label: dict.storefront.flashSeconds },
  ];

  return (
    <section
      aria-label={dict.storefront.flashEyebrow}
      className="relative isolate my-16 overflow-hidden bg-ink text-ivory sm:my-20 lg:my-24"
    >
      {/* Restrained campaign background — contained by overflow-hidden */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-1/2 h-72 w-72 -translate-y-1/2 rounded-full bg-wine/45 blur-3xl" />
        <div className="absolute -right-16 -top-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl" />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/40 to-transparent"
      />

      <div className="site-container relative flex flex-col gap-8 py-10 sm:py-12 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:py-14">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-200">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{dict.storefront.flashEyebrow}</span>
            <span aria-hidden="true" className="text-ivory/40">
              ·
            </span>
            <span className="text-ivory/70">{dict.storefront.flashLimited}</span>
          </p>
          {/* {title && (
            <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-ivory">
              {title}
            </h2>
          )} */}
          <h2 className="font-display text-3xl font-medium leading-[1.08] tracking-tight text-ivory [text-wrap:balance] sm:text-4xl lg:text-[2.75rem]">
            {title}
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-stone-300">{body}</p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end lg:shrink-0 lg:flex-col lg:items-end xl:flex-row xl:items-end">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-ivory/60">
              {dict.storefront.flashEndsIn}
            </p>
            <div aria-live="off" className="flex items-start gap-2">
              {countdownUnits.map((unit) => (
                <div
                  key={unit.label}
                  className="flex min-w-[62px] flex-col items-center border border-ivory/15 bg-white/[0.04] px-3 py-2 backdrop-blur-sm"
                >
                  <span className="font-mono text-xl font-medium leading-none text-ivory tabular-nums sm:text-2xl">
                    {unit.value}
                  </span>
                  <span className="mt-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-ivory/55">
                    {unit.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onShopOffers}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 self-start whitespace-nowrap bg-amber-200 px-7 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink transition-colors hover:bg-amber-100 sm:self-auto"
          >
            {dict.storefront.flashShopOffers}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
