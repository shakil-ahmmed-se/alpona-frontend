/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { Campaign } from '../../shared/types/domain';

const SESSION_PREFIX = 'alpona_camp_session_';
const DAY_PREFIX = 'alpona_camp_day_';
const TODAY = new Date().toISOString().slice(0, 10);

interface PromotionalPopupProps {
  onClose?: () => void;
}

export function PromotionalPopup({ onClose }: PromotionalPopupProps) {
  const { locale, dict } = useI18n();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef = useRef(true);

  const isDismissed = (c: Campaign): boolean => {
    if (c.displayFrequency === 'once_per_session') {
      return Boolean(sessionStorage.getItem(`${SESSION_PREFIX}${c.id}`));
    }
    if (c.displayFrequency === 'once_per_day') {
      return localStorage.getItem(`${DAY_PREFIX}${c.id}`) === TODAY;
    }
    return Boolean(sessionStorage.getItem(`${SESSION_PREFIX}${c.id}`));
  };

  const eligibleCampaigns = useMemo(() => {
    const now = new Date().toISOString();
    return campaigns.filter(
      (c) =>
        c.status === 'published' &&
        c.startDate <= now &&
        c.endDate >= now &&
        !isDismissed(c),
    );
  }, [campaigns]);

  const dismiss = (c: Campaign) => {
    if (c.displayFrequency === 'once_per_day') {
      localStorage.setItem(`${DAY_PREFIX}${c.id}`, TODAY);
    } else {
      sessionStorage.setItem(`${SESSION_PREFIX}${c.id}`, '1');
    }
  };

  const loadCampaigns = useCallback(async () => {
    try {
      const rows = await repositories.settings.listActiveStorefrontCampaigns();
      setCampaigns(rows);
    } catch {
      // Silently degrade: no campaigns to show.
    } finally {
      if (activeRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    void loadCampaigns();
    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loadCampaigns]);

  // Auto-open when eligible campaigns are ready and none are currently showing.
  useEffect(() => {
    if (!mounted || loading || eligibleCampaigns.length === 0 || open) return;
    setOpen(true);
    setIndex(0);
  }, [mounted, loading, eligibleCampaigns.length, open]);

  const campaign = eligibleCampaigns[index];

  const next = useCallback(() => {
    if (eligibleCampaigns.length <= 1) return;
    setIndex((prev) => (prev + 1) % eligibleCampaigns.length);
  }, [eligibleCampaigns.length]);

  const prev = useCallback(() => {
    if (eligibleCampaigns.length <= 1) return;
    setIndex((prev) => (prev - 1 + eligibleCampaigns.length) % eligibleCampaigns.length);
  }, [eligibleCampaigns.length]);

  const handleClose = useCallback(() => {
    if (campaign) dismiss(campaign);
    setOpen(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    onClose?.();
  }, [campaign, onClose]);

  // Autoplay
  useEffect(() => {
    if (!open || !campaign?.autoplayEnabled || eligibleCampaigns.length <= 1) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const interval = Math.max(1000, Number(campaign.autoplayInterval) || 5000);
    timerRef.current = setInterval(next, interval);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, campaign, next, eligibleCampaigns.length]);

  if (!mounted || loading) return null;
  if (eligibleCampaigns.length === 0) return null;

  const ctaLabel =
    locale === 'bn'
      ? (campaign?.ctaText || 'এখন কিনুন')
      : campaign?.ctaText || 'Shop Now';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bn' ? 'প্রচার পপ-আপ' : 'Promotional Popup'}
      className="fixed inset-0 z-50 flex items-center justify-center"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        onClick={handleClose}
      />
      <div
        className="relative w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-3 right-3 z-10 p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors"
          aria-label={locale === 'bn' ? 'বন্ধ করুন' : 'Close'}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex-1 items-center justify-center relative overflow-hidden bg-stone-50">
          {eligibleCampaigns.map((c: Campaign, i: number) => (
            <div
              key={c.id}
              className={`absolute inset-0 flex items-center justify-center p-6 transition-opacity duration-300 ease-in-out ${
                i === index ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
            >
              <div className="max-w-lg text-center">
                <img
                  src={c.imageUrl}
                  alt={locale === 'bn' && c.nameBn ? c.nameBn : c.nameEn}
                  className="mx-auto max-h-64 object-cover rounded-xl border border-stone-200 bg-white shadow-lg mb-4"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22640%22 height=%22360%22><rect width=%22640%22 height=%22360%22 fill=%22%23f3f4f6%22/><text x=%2250%22 y=%2250%22 font-size=%2216%22 text-anchor=%22middle%22 dy=%22.3em%22 fill=%22%239ca3af%22>Image</text></svg>';
                  }}
                />
                <h3
                  className="text-xl font-semibold text-stone-900 mb-1"
                  title={locale === 'bn' && c.nameBn ? c.nameBn : c.nameEn}
                >
                  {locale === 'bn' && c.nameBn ? c.nameBn : c.nameEn}
                </h3>
                {c.descriptionEn && (
                  <p className="text-sm text-stone-600 mb-5 max-w-md mx-auto">
                    {locale === 'bn' && c.descriptionBn ? c.descriptionBn : c.descriptionEn}
                  </p>
                )}
                <a
                  href={c.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors"
                >
                  {ctaLabel}
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
          {eligibleCampaigns.length > 1 && (
            <>
              <button
                type="button"
                onClick={prev}
                className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-2 text-stone-600 hover:text-stone-900 bg-white/80 backdrop-blur rounded-full hover:bg-white transition-colors"
                aria-label="Previous"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={next}
                className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-2 text-stone-600 hover:text-stone-900 bg-white/80 backdrop-blur rounded-full hover:bg-white transition-colors"
                aria-label="Next"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex gap-1.5">
                {eligibleCampaigns.map((_: Campaign, i: number) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIndex(i)}
                    className={`w-2 h-2 rounded-full transition-colors ${
                      i === index
                        ? 'bg-stone-900'
                        : 'bg-stone-300 hover:bg-stone-400'
                    }`}
                    aria-label={`Slide ${i + 1}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-stone-100 bg-white/80 backdrop-blur px-6 py-3 flex items-center justify-between text-xs">
          <span className="text-stone-500">
            {locale === 'bn'
              ? `অভিযান ${index + 1} এর ${eligibleCampaigns.length}`
              : `Campaign ${index + 1} of ${eligibleCampaigns.length}`}
          </span>
          <span className="text-stone-400">
            {new Date(campaign.startDate).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
            {' - '}
            {new Date(campaign.endDate).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
        </div>
      </div>
    </div>
  );
}
