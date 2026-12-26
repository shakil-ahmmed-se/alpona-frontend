/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Heart, ShoppingBag } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import type { Product } from '../../shared/types/domain';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { useWishlist } from './WishlistContext';
import { getDiscountPercent, getProductCardImages } from './productPreview';
import type { ProductStockInfo } from './searchAndStock';

interface ProductCardProps {
  product: Product;
  stockInfo?: ProductStockInfo;
  onOpenProduct: (slug: string) => void;
  onQuickView: (slug: string) => void;
  priority?: boolean;
}

export function ProductCard({
  product,
  stockInfo,
  onOpenProduct,
  onQuickView,
  priority = false,
}: ProductCardProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const displayPrice = product.discountPricePoisha ?? product.basePricePoisha;
  const discountPct = getDiscountPercent(product.basePricePoisha, product.discountPricePoisha);
  const images = getProductCardImages(product.categoryId, product.id);
  const saved = isWishlisted(product.id);
  const productName = locale === 'bn' ? product.nameBn : product.nameEn;
  const isNew = product.tags.includes('new');
  const quickViewLabel = `${dict.actions.quickView}: ${productName}`;

  let stockLabel: string | null = null;
  let stockClass = 'text-stone-500';
  let dotClass = 'bg-stone-400';
  if (stockInfo?.status === 'out_of_stock') {
    stockLabel = dict.storefront.outOfStock;
    stockClass = 'text-rose-700';
    dotClass = 'bg-rose-600';
  } else if (stockInfo?.status === 'low_stock') {
    stockLabel = dict.storefront.lowStock.replace('{count}', formatCount(stockInfo.available));
    stockClass = 'text-amber-800';
    dotClass = 'bg-amber-500';
  } else if (stockInfo?.status === 'in_stock') {
    stockLabel = dict.storefront.inStock;
    stockClass = 'text-teal-800';
    dotClass = 'bg-teal-700';
  }

  return (
    <article className="group relative flex min-w-0 flex-col">
      <div className="relative aspect-[3/4] overflow-hidden bg-stone-200/70">
        <button
          type="button"
          onClick={() => onOpenProduct(product.slug)}
          aria-label={`${dict.storefront.cardViewDetails}: ${productName}`}
          className="absolute inset-0 block h-full w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
        >
          <ProductImageFrame
            src={images.primary}
            alt={productName}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            className="transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
          />
          {images.secondary !== images.primary && (
            <ProductImageFrame
              src={images.secondary}
              alt=""
              loading="lazy"
              className="absolute inset-0 opacity-0 transition-opacity duration-500 ease-out group-hover:opacity-100"
            />
          )}
        </button>

        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5 sm:left-3 sm:top-3">
          {discountPct !== null && (
            <span className="bg-wine px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white tabular-nums">
              -{formatCount(discountPct)}%
            </span>
          )}
          {isNew && discountPct === null && (
            <span className="border border-ink/10 bg-ivory/95 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink backdrop-blur">
              {dict.storefront.cardNew}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={saved ? dict.storefront.removeFromWishlist : dict.storefront.saveToWishlist}
          aria-pressed={saved}
          className={`absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur transition-colors cursor-pointer sm:right-3 sm:top-3 ${
            saved
              ? 'bg-wine text-white'
              : 'bg-ivory/90 text-ink hover:bg-ivory hover:text-wine'
          }`}
        >
          <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>

        {/* Desktop hover action bar */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 hidden translate-y-2 opacity-0 transition-all duration-300 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 lg:block">
          <button
            type="button"
            onClick={() => onQuickView(product.slug)}
            aria-label={quickViewLabel}
            className="flex w-full items-center justify-center gap-2 bg-ivory/95 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink backdrop-blur transition-colors hover:bg-ink hover:text-ivory cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            {dict.actions.quickView}
          </button>
        </div>

        {/* Touch quick-view access */}
        <button
          type="button"
          onClick={() => onQuickView(product.slug)}
          aria-label={quickViewLabel}
          className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-ivory/90 text-ink backdrop-blur transition-colors hover:bg-ink hover:text-ivory cursor-pointer lg:hidden"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-1 flex-col pt-3">
        <div className="flex items-center justify-between gap-2 text-[9.5px] font-medium uppercase tracking-[0.14em] text-stone-500">
          <span className="min-w-0 truncate">
            {product.brand} · {product.fabric}
          </span>
          {stockLabel && (
            <span className={`inline-flex shrink-0 items-center gap-1 ${stockClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
              <span className="max-w-[92px] truncate">{stockLabel}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenProduct(product.slug)}
          className="mt-1.5 text-left cursor-pointer focus:outline-none focus-visible:underline"
        >
          <h3 className="font-sans text-[13px] font-medium leading-snug text-ink line-clamp-2 transition-colors group-hover:text-wine sm:text-sm">
            {productName}
          </h3>
        </button>

        {product.sizes && product.sizes.length > 0 && (
          <p className="mt-1.5 truncate text-[10px] uppercase tracking-[0.1em] text-stone-500">
            {dict.storefront.cardSizesLabel}: {product.sizes.slice(0, 5).join(' · ')}
          </p>
        )}

        <div className="mt-auto flex items-baseline gap-2 pt-2 tabular-nums">
          <span className="text-sm font-semibold text-ink sm:text-[15px]">
            {formatPrice(displayPrice)}
          </span>
          {product.discountPricePoisha !== null && (
            <span className="text-xs text-stone-400 line-through">
              {formatPrice(product.basePricePoisha)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
