/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';

interface ShopByCategoryProps {
  onSelectCategory: (categorySlug: string) => void;
}

interface CategoryCardConfig {
  id: string;
  slug: 'women' | 'men' | 'kids';
  imageUrl: string;
  imagePosition: string;
  titleKey: 'categoryWomenTitle' | 'categoryMenTitle' | 'categoryKidsTitle';
  bodyKey: 'categoryWomenBody' | 'categoryMenBody' | 'categoryKidsBody';
}

const CATEGORY_CARDS: ReadonlyArray<CategoryCardConfig> = [
  {
    id: 'women',
    slug: 'women',
    imageUrl: '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
    imagePosition: '50% 18%',
    titleKey: 'categoryWomenTitle',
    bodyKey: 'categoryWomenBody',
  },
  {
    id: 'men',
    slug: 'men',
    imageUrl: '/src/assets/images/mens_panjabi_fit_1797936690205.jpg',
    imagePosition: '50% 14%',
    titleKey: 'categoryMenTitle',
    bodyKey: 'categoryMenBody',
  },
  {
    id: 'kids',
    slug: 'kids',
    imageUrl: '/src/assets/images/kids_cotton_fit_1797936701593.jpg',
    imagePosition: '50% 18%',
    titleKey: 'categoryKidsTitle',
    bodyKey: 'categoryKidsBody',
  },
];

export function ShopByCategory({ onSelectCategory }: ShopByCategoryProps) {
  const { dict } = useI18n();

  return (
    <section aria-labelledby="shop-by-category-heading" className="bg-sand py-16 sm:py-20 lg:py-24">
      <div className="site-container">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <p className="storefront-eyebrow text-wine">{dict.storefront.shopByCategoryEyebrow}</p>
            <h2
              id="shop-by-category-heading"
              className="font-display text-4xl font-medium leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl [text-wrap:balance]"
            >
              {dict.storefront.shopByCategoryTitle}
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-stone-600 sm:text-[15px]">
            {dict.storefront.shopByCategoryBody}
          </p>
        </div>

        <div className="mt-9 grid gap-3 sm:mt-12 sm:grid-cols-3 sm:gap-4 lg:gap-6">
          {CATEGORY_CARDS.map((card, index) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectCategory(card.slug)}
              aria-label={`${dict.storefront.categoryShopCta}: ${dict.storefront[card.titleKey]}`}
              className="group relative block aspect-[4/5] overflow-hidden bg-stone-300 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 sm:aspect-[3/4]"
            >
              <ProductImageFrame
                src={card.imageUrl}
                alt={dict.storefront[card.bodyKey]}
                loading="lazy"
                style={{ objectPosition: card.imagePosition }}
                className="transition-transform duration-[1100ms] ease-out group-hover:scale-[1.045]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/25 to-ink/5"
              />
              <span className="absolute left-4 top-4 text-[11px] font-medium tracking-[0.28em] text-ivory/85 tabular-nums sm:left-5 sm:top-5">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 lg:p-7">
                <h3 className="font-display text-3xl font-medium leading-none text-white sm:text-4xl lg:text-[2.75rem]">
                  {dict.storefront[card.titleKey]}
                </h3>
                <p className="mt-2 max-w-[15rem] text-xs leading-relaxed text-stone-100/85 sm:text-[13px]">
                  {dict.storefront[card.bodyKey]}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 border-b border-amber-200/70 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">
                  {dict.storefront.categoryShopCta}
                  <ArrowUpRight
                    className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
