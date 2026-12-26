/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';

interface LookbookEditsProps {
  onSelectCategory: (categorySlug: string) => void;
}

interface LookbookCard {
  id: string;
  categorySlug: string;
  imageUrl: string;
  imagePosition: string;
  tagKey: 'lookbookWomenTag' | 'lookbookMenTag' | 'lookbookCasualTag' | 'lookbookKidsTag';
  titleKey: 'lookbookWomenTitle' | 'lookbookMenTitle' | 'lookbookCasualTitle' | 'lookbookKidsTitle';
  blurbKey:
    | 'lookbookWomenBlurb'
    | 'lookbookMenBlurb'
    | 'lookbookCasualBlurb'
    | 'lookbookKidsBlurb';
}

const LOOKBOOK_CARDS: ReadonlyArray<LookbookCard> = [
  {
    id: 'women',
    categorySlug: 'women',
    imageUrl: '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
    imagePosition: '55% 50%',
    tagKey: 'lookbookWomenTag',
    titleKey: 'lookbookWomenTitle',
    blurbKey: 'lookbookWomenBlurb',
  },
  {
    id: 'men',
    categorySlug: 'men',
    imageUrl: '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
    imagePosition: '50% 50%',
    tagKey: 'lookbookMenTag',
    titleKey: 'lookbookMenTitle',
    blurbKey: 'lookbookMenBlurb',
  },
  {
    id: 'casual',
    categorySlug: 'men',
    imageUrl: '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
    imagePosition: '50% 50%',
    tagKey: 'lookbookCasualTag',
    titleKey: 'lookbookCasualTitle',
    blurbKey: 'lookbookCasualBlurb',
  },
  {
    id: 'kids',
    categorySlug: 'kids',
    imageUrl: '/src/assets/images/kids_cotton_apparel_1797252665030.jpg',
    imagePosition: '50% 50%',
    tagKey: 'lookbookKidsTag',
    titleKey: 'lookbookKidsTitle',
    blurbKey: 'lookbookKidsBlurb',
  },
];

export function LookbookEdits({ onSelectCategory }: LookbookEditsProps) {
  const { dict } = useI18n();

  return (
    <section
      id="lookbook"
      aria-labelledby="lookbook-heading"
      className="site-container pt-16 sm:pt-20 lg:pt-24"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <p className="storefront-eyebrow text-wine">{dict.storefront.lookbookEyebrow}</p>
          <h2
            id="lookbook-heading"
            className="scroll-mt-28 font-display text-4xl font-medium leading-[1.05] tracking-tight text-ink [text-wrap:balance] sm:text-5xl"
          >
            {dict.storefront.lookbookTitle}
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-stone-600">
          {dict.storefront.lookbookSubtitle}
        </p>
      </div>

      <div className="mt-9 grid grid-cols-2 gap-3 sm:gap-4 lg:mt-12 lg:grid-cols-4 lg:gap-5">
        {LOOKBOOK_CARDS.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onSelectCategory(card.categorySlug)}
            aria-label={`${dict.storefront.lookbookShopEdit}: ${dict.storefront[card.titleKey]}`}
            className="group relative block aspect-[3/4] cursor-pointer overflow-hidden bg-stone-200 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            <ProductImageFrame
              src={card.imageUrl}
              alt={dict.storefront[card.titleKey]}
              style={{ objectPosition: card.imagePosition }}
              className="transition-transform duration-[1100ms] ease-out group-hover:scale-[1.05]"
            />

            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/25 to-ink/5"
            />

            <span className="absolute left-4 top-4 hidden text-[10px] font-semibold uppercase tracking-[0.2em] text-ivory/85 sm:left-5 sm:top-5 sm:block">
              {dict.storefront[card.tagKey]}
            </span>

            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 lg:p-6">
              <h3 className="font-display text-2xl font-medium leading-none text-white sm:text-3xl">
                {dict.storefront[card.titleKey]}
              </h3>
              <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-stone-200/85 sm:text-xs">
                {dict.storefront[card.blurbKey]}
              </p>
              <span className="mt-3.5 inline-flex items-center gap-1.5 border-b border-amber-200/70 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">
                {dict.storefront.lookbookShopEdit}
                <ArrowUpRight
                  className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
