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

function getNextMidnightEndMs(): number {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (end.getTime() <= now.getTime() + 60_000) {
    end.setDate(end.getDate() + 1);
  }
  return end.getTime();
}

export function FlashSaleStrip({ onShopOffers }: FlashSaleStripProps) {
  const { locale } = useI18n();
  const [endMs] = useState<number>(() => getNextMidnightEndMs());
  const [countdown, setCountdown] = useState(() => getFlashSaleCountdown(endMs));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getFlashSaleCountdown(endMs));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endMs]);

  if (countdown.expired) return null;

  return (
    <section
      aria-label={locale === 'bn' ? 'আজকের ফ্ল্যাশ সেল' : 'Seasonal Flash Sale'}
      className="bg-stone-900 text-stone-50 rounded-xl px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-teal-700/30 border border-teal-500/40 flex items-center justify-center shrink-0">
          <Tag className="w-4 h-4 text-teal-300" />
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-semibold text-white">
            {locale === 'bn'
              ? 'সিজনাল ফ্ল্যাশ সেল · EID15 কোডে ১৫% ছাড়'
              : 'Seasonal Flash Sale · Extra 15% Off with EID15'}
          </p>
          <p className="text-xs text-stone-300">
            {locale === 'bn'
              ? 'ন্যূনতম ৳২,০০০ অর্ডারে প্রযোজ্য · নির্বাচিত পাঞ্জাবি, কুর্তি ও কটন পণ্যে ছাড়'
              : 'Valid on orders over ৳2,000 · Selected Panjabi, Kurtis & everyday cotton styles'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <div
          aria-live="off"
          className="font-mono text-sm font-semibold text-teal-200 tracking-wider tabular-nums bg-stone-800 border border-stone-700 rounded-lg px-3 py-1.5"
        >
          {countdown.hours}:{countdown.minutes}:{countdown.seconds}
        </div>
        <button
          type="button"
          onClick={onShopOffers}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-stone-900 bg-white hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <span>{locale === 'bn' ? 'অফার দেখুন' : 'Shop Offers'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}
