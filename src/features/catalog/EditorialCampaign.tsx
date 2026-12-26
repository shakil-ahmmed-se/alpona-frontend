/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowRight, Check } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';

interface EditorialCampaignProps {
  onShopNew: () => void;
  onViewLookbook: () => void;
}

export function EditorialCampaign({ onShopNew, onViewLookbook }: EditorialCampaignProps) {
  const { dict } = useI18n();
  const points = [
    dict.storefront.editorialPoint1,
    dict.storefront.editorialPoint2,
    dict.storefront.editorialPoint3,
  ];

  return (
    <section
      aria-labelledby="editorial-campaign-heading"
      className="relative isolate overflow-hidden bg-ink text-ivory"
    >
      <div className="grid lg:grid-cols-[1.08fr_0.92fr]">
        <div className="relative min-h-[320px] overflow-hidden sm:min-h-[440px] lg:min-h-[640px]">
          <ProductImageFrame
            src="/src/assets/images/hero_alpona_atelier_1797252664271.jpg"
            alt={dict.storefront.editorialImageAlt}
            loading="lazy"
            style={{ objectPosition: '64% 50%' }}
            className="absolute inset-0 h-full w-full"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-ink/60 via-transparent to-ink/10 lg:bg-gradient-to-r lg:from-ink/20 lg:via-transparent lg:to-ink/30"
          />
          <p className="absolute bottom-5 left-5 hidden text-[10px] font-medium uppercase tracking-[0.3em] text-ivory/75 sm:block lg:bottom-8 lg:left-10">
            {dict.storefront.editorialEyebrow}
          </p>
        </div>

        <div className="flex flex-col justify-center px-5 py-14 sm:px-10 sm:py-16 lg:px-12 lg:py-20 xl:px-20">
          <p className="storefront-eyebrow text-amber-200/90">{dict.storefront.editorialEyebrow}</p>
          <h2
            id="editorial-campaign-heading"
            className="mt-4 font-display text-4xl font-medium leading-[1.02] text-ivory sm:text-5xl xl:text-6xl [text-wrap:balance]"
          >
            {dict.storefront.editorialTitle}
          </h2>
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-stone-300 sm:text-[15px]">
            {dict.storefront.editorialBody}
          </p>

          <ul className="mt-8 space-y-3 border-t border-white/10 pt-6 text-sm text-stone-200">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-amber-200/60 text-amber-200">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onShopNew}
              className="inline-flex items-center gap-2 bg-amber-200 px-6 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink transition-colors hover:bg-amber-100 cursor-pointer"
            >
              {dict.storefront.editorialShopNew}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onViewLookbook}
              className="inline-flex items-center gap-2 border border-white/30 px-6 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ivory transition-colors hover:border-white hover:bg-white/10 cursor-pointer"
            >
              {dict.storefront.editorialViewLookbook}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
