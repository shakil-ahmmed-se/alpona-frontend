/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImageOff, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { Campaign } from '../../shared/types/domain';

const SESSION_PREFIX = 'alpona_camp_session_';
const DAY_PREFIX = 'alpona_camp_day_';

interface PromotionalPopupProps {
  onClose?: () => void;
}

function formatCampaignDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function CampaignBanner({ campaign, title }: { campaign: Campaign; title: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [campaign.imageUrl]);

  const hasImage = Boolean(campaign.imageUrl) && !failed;

  return (
    <div className="relative aspect-[16/9] max-h-[48dvh] min-h-[180px] w-full overflow-hidden bg-surface">
      {hasImage ? (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-2xl"
            style={{ backgroundImage: `url("${campaign.imageUrl}")` }}
          />
          <img
            src={campaign.imageUrl}
            alt={title}
            className="absolute inset-0 h-full w-full object-contain"
            onError={() => setFailed(true)}
          />
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface px-6 text-center">
          <ImageOff className="h-8 w-8 text-wine" aria-hidden="true" />
          <span className="font-display text-lg font-semibold text-primary">{title}</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-primary/35 via-transparent to-primary/10"
      />
    </div>
  );
}

export function PromotionalPopup({ onClose }: PromotionalPopupProps) {
  const { locale } = useI18n();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);
  const [index, setIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef = useRef(true);

  const today = new Date().toISOString().slice(0, 10);

  const isDismissed = (c: Campaign): boolean => {
    if (c.displayFrequency === 'once_per_day') {
      return localStorage.getItem(`${DAY_PREFIX}${c.id}`) === today;
    }
    // `once_per_session` and `every_visit` are dismissed for the current tab session.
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns]);

  const dismiss = useCallback((c: Campaign) => {
    if (c.displayFrequency === 'once_per_day') {
      localStorage.setItem(`${DAY_PREFIX}${c.id}`, today);
    } else {
      sessionStorage.setItem(`${SESSION_PREFIX}${c.id}`, '1');
    }
  }, [today]);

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

  // Auto-open once per mount when eligible campaigns are ready.
  useEffect(() => {
    if (autoOpened || !mounted || loading || eligibleCampaigns.length === 0) return;
    setAutoOpened(true);
    setOpen(true);
    setIndex(0);
  }, [autoOpened, mounted, loading, eligibleCampaigns.length]);

  // Keep the active index valid if the eligible list shrinks.
  useEffect(() => {
    if (eligibleCampaigns.length > 0 && index >= eligibleCampaigns.length) {
      setIndex(0);
    }
  }, [eligibleCampaigns.length, index]);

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
  }, [campaign, dismiss, onClose]);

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

  // Lock page scroll and close on Escape while the popup is open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, handleClose]);

  if (!mounted || loading) return null;
  if (eligibleCampaigns.length === 0 || !campaign || !open) return null;

  const title = locale === 'bn' && campaign.nameBn ? campaign.nameBn : campaign.nameEn;
  const description =
    locale === 'bn' && campaign.descriptionBn
      ? campaign.descriptionBn
      : campaign.descriptionEn;
  const ctaLabel =
    locale === 'bn' ? (campaign.ctaText || 'এখন কিনুন') : campaign.ctaText || 'Shop Now';
  const ctaHref = campaign.ctaUrl || '/';
  const startLabel = formatCampaignDate(campaign.startDate, locale);
  const endLabel = formatCampaignDate(campaign.endDate, locale);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bn' ? 'প্রচার পপ-আপ' : 'Promotional Popup'}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-primary/70 backdrop-blur-sm"
        onClick={handleClose}
      />
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl">
        <button
          type="button"
          onClick={handleClose}
          className="absolute right-3 top-3 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas/95 text-primary shadow-sm transition-colors hover:bg-wine hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine focus-visible:ring-offset-2"
          aria-label={locale === 'bn' ? 'বন্ধ করুন' : 'Close'}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative">
            <CampaignBanner campaign={campaign} title={title} />

            {eligibleCampaigns.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={prev}
                  className="absolute left-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-canvas/90 text-primary shadow-sm backdrop-blur transition-colors hover:bg-wine hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine focus-visible:ring-offset-2"
                  aria-label={locale === 'bn' ? 'আগের প্রচার' : 'Previous campaign'}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={next}
                  className="absolute right-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-canvas/90 text-primary shadow-sm backdrop-blur transition-colors hover:bg-wine hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine focus-visible:ring-offset-2"
                  aria-label={locale === 'bn' ? 'পরের প্রচার' : 'Next campaign'}
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-1.5">
                  {eligibleCampaigns.map((c, i) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setIndex(i)}
                      className={`h-2 rounded-full shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine focus-visible:ring-offset-2 ${
                        i === index ? 'w-5 bg-ivory' : 'w-2 bg-ivory/60 hover:bg-ivory/90'
                      }`}
                      aria-label={
                        locale === 'bn' ? `স্লাইড ${i + 1}` : `Show campaign ${i + 1}`
                      }
                      aria-current={i === index ? 'true' : undefined}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="px-5 pb-6 pt-5 text-center sm:px-8 sm:pb-7 sm:pt-6">
            <h3 className="font-display text-2xl font-semibold leading-tight text-primary sm:text-3xl">
              {title}
            </h3>
            {description && (
              <p className="mx-auto mt-2.5 max-w-prose whitespace-pre-line text-sm leading-relaxed text-secondary">
                {description}
              </p>
            )}
            <a
              href={ctaHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary mt-5 px-6"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-surface px-5 py-3 text-xs sm:px-6">
          <span className="font-medium text-primary">
            {locale === 'bn'
              ? `প্রচার ${index + 1} / ${eligibleCampaigns.length}`
              : `Campaign ${index + 1} of ${eligibleCampaigns.length}`}
          </span>
          <span className="text-secondary">
            {startLabel}
            {startLabel && endLabel ? ' – ' : ''}
            {endLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
