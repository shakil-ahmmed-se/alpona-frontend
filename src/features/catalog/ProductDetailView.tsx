/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Heart,
  Link2,
  MapPin,
  Minus,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { HERO_BANNER_IMAGE } from '../../mocks/seed';
import { repositories } from '../../services/repositories';
import type { ProductDetailAggregate } from '../../services/repositories/interfaces';
import type { Category, DeliveryZone, Outlet, Product } from '../../shared/types/domain';
import {
  EmptyState,
  ErrorBanner,
  ProductImageFrame,
} from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
import { getCategoryPreviewImage, getProductCardImages } from './productPreview';
import {
  buildProductGallerySlides,
  computeProductSpecs,
  computeVariantPriceSummary,
  formatDeliveryZoneInfo,
} from './productGalleryHelpers';
import { ProductCareAndReviews, type ProductInfoTab } from './ProductCareAndReviews';
import { buildProductJsonLd } from './seoAndGrowthHelpers';
import { ProductGallery } from './ProductGallery';
import { SizeGuideModal } from './SizeGuideModal';
import {
  getColorOptions,
  getMaxOrderableQty,
  getSizeOptionsForColor,
  getVariantAvailableStock,
  resolveSizeAfterColorChange,
} from './variantLogic';
import { useWishlist } from './WishlistContext';

interface ProductDetailViewProps {
  slug: string;
  initialColor: string | null;
  initialSize: string | null;
  onSyncQuery: (slug: string, color: string | null, size: string | null) => void;
  onBackToShop: () => void;
  onSelectCategory?: (topSlug: string, subSlug?: string | null) => void;
  onSelectProduct: (slug: string) => void;
  onProceedToCheckout?: () => void;
}

export function ProductDetailView({
  slug,
  initialColor,
  initialSize,
  onSyncQuery,
  onBackToShop,
  onSelectCategory,
  onSelectProduct,
  onProceedToCheckout,
}: ProductDetailViewProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist, recordViewed, recentSlugs } = useWishlist();

  const [detail, setDetail] = useState<ProductDetailAggregate | null>(null);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedColor, setSelectedColor] = useState<string | null>(initialColor);
  const [selectedSize, setSelectedSize] = useState<string | null>(initialSize);
  const [activeThumbIdx, setActiveThumbIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeInfoTab, setActiveInfoTab] = useState<ProductInfoTab>('reviews');
  const [reviewCount, setReviewCount] = useState(0);

  const loadProduct = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const productRepo = repositories.products as typeof repositories.products & {
        getRelated?: (slug: string, limit?: number, signal?: AbortSignal) => Promise<Product[]>;
      };
      const [agg, outletList, zoneList, categoryList, related] = await Promise.all([
        repositories.products.getBySlug(slug),
        repositories.settings.listOutlets(),
        repositories.settings.listDeliveryZones(),
        repositories.products.listCategories(),
        productRepo.getRelated ? productRepo.getRelated(slug, 3, signal) : Promise.resolve([]),
      ]);
      if (signal?.aborted) return;
      setDetail(agg);
      setOutlets(outletList);
      setDeliveryZones(zoneList);
      setCategories(categoryList);

      if (agg) {
        const colors = getColorOptions(agg.variants, agg.images, agg.inventory);
        const validColor =
          colors.find((c) => c.colorName.toLowerCase() === (initialColor ?? '').toLowerCase())
            ?.colorName ??
          colors.find((c) => c.totalAvailable > 0)?.colorName ??
          colors[0]?.colorName ??
          null;

        const validSize = validColor
          ? resolveSizeAfterColorChange(agg.variants, agg.inventory, validColor, initialSize)
          : null;

        setSelectedColor(validColor);
        setSelectedSize(validSize);
        setActiveThumbIdx(0);
        setQty(1);
        setActiveInfoTab('reviews');
        onSyncQuery(agg.product.slug, validColor, validSize);
        setRelatedProducts(related);
      }
    } catch (err) {
      if (signal?.aborted) return;
      setLoadError(err instanceof Error ? err.message : dict.storefront.loadErrorBody);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [slug, initialColor, initialSize, onSyncQuery, dict.storefront.loadErrorBody]);

  useEffect(() => {
    const controller = new AbortController();
    void loadProduct(controller.signal);
    return () => controller.abort();
  }, [loadProduct]);

  useEffect(() => {
    if (detail?.product.slug) {
      recordViewed(detail.product.slug);
    }
  }, [detail?.product.slug, recordViewed]);

  useEffect(() => {
    const productId = detail?.product.id;
    if (!productId) {
      setReviewCount(0);
      return;
    }
    let cancelled = false;
    void repositories.reviews
      .listApproved(productId)
      .then((rows) => {
        if (!cancelled) setReviewCount(rows.length);
      })
      .catch(() => {
        if (!cancelled) setReviewCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [detail?.product.id]);

  useEffect(() => {
    if (!detail || typeof document === 'undefined') return;
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: detail.product.nameEn,
      description: detail.product.descriptionEn,
      image: detail.images.map((i) => i.url),
      sku: detail.variants[0]?.sku,
      offers: {
        '@type': 'Offer',
        priceCurrency: 'BDT',
        price: (detail.product.discountPricePoisha ?? detail.product.basePricePoisha) / 100,
        availability:
          detail.inventory.some((i) => i.onHand - i.reserved > 0)
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
      },
    };
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'product-ld-json';
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);
    return () => {
      document.getElementById('product-ld-json')?.remove();
    };
  }, [detail]);

  useEffect(() => {
    if (!detail || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const pName = locale === 'bn' ? detail.product.nameBn : detail.product.nameEn;
    document.title = `${pName} — ${dict.brand.name}`;
    const totalAvail = detail.inventory.reduce(
      (sum, row) => sum + Math.max(0, row.onHand - row.reserved),
      0,
    );
    const jsonLd = buildProductJsonLd({
      name: pName,
      description: locale === 'bn' ? detail.product.descriptionBn : detail.product.descriptionEn,
      brand: detail.product.brand,
      sku: detail.variants[0]?.sku ?? detail.product.slug.toUpperCase(),
      url: typeof window !== 'undefined' ? window.location.href : '',
      imageUrl: getCategoryPreviewImage(detail.product.categoryId),
      pricePoisha: detail.product.discountPricePoisha ?? detail.product.basePricePoisha,
      inStock: totalAvail > 0,
      ratingValue: detail.product.rating,
      reviewCount,
    });
    const scriptId = 'alpona-product-jsonld';
    let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(jsonLd);
    return () => {
      document.title = prevTitle;
      const existing = document.getElementById(scriptId);
      if (existing) existing.remove();
    };
  }, [detail, locale, dict.brand.name, reviewCount]);

  useEffect(() => {
    if (!detail?.product.slug || recentSlugs.length === 0) {
      setRecentProducts([]);
      return;
    }
    let cancelled = false;
    void repositories.products
      .list({ page: 1, pageSize: 50 })
      .then((res) => {
        if (cancelled) return;
        const bySlug = new Map(res.items.map((p) => [p.slug, p]));
        setRecentProducts(
          recentSlugs
            .filter((s) => s !== detail.product.slug)
            .map((s) => bySlug.get(s))
            .filter((p): p is Product => Boolean(p))
            .slice(0, 4),
        );
      })
      .catch(() => {
        if (!cancelled) setRecentProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [detail?.product.slug, recentSlugs]);

  const colorOptions = useMemo(() => {
    if (!detail) return [];
    return getColorOptions(detail.variants, detail.images, detail.inventory);
  }, [detail]);

  const activeColorOption = useMemo(
    () => colorOptions.find((c) => c.colorName === selectedColor) ?? colorOptions[0] ?? null,
    [colorOptions, selectedColor],
  );

  const sizeOptions = useMemo(() => {
    if (!detail || !selectedColor) return [];
    return getSizeOptionsForColor(detail.variants, detail.inventory, selectedColor);
  }, [detail, selectedColor]);

  const selectedSizeOption = useMemo(
    () => sizeOptions.find((s) => s.size === selectedSize) ?? null,
    [sizeOptions, selectedSize],
  );

  const handleSelectColor = (colorName: string) => {
    if (!detail) return;
    const nextSize = resolveSizeAfterColorChange(
      detail.variants,
      detail.inventory,
      colorName,
      selectedSize,
    );
    setSelectedColor(colorName);
    setSelectedSize(nextSize);
    setActiveThumbIdx(0);
    setQty(1);
    onSyncQuery(detail.product.slug, colorName, nextSize);
  };

  const handleSelectSize = (size: string) => {
    if (!detail) return;
    setSelectedSize(size);
    setQty(1);
    onSyncQuery(detail.product.slug, selectedColor, size);
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-5 w-32 bg-stone-200 rounded animate-pulse" />
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6 aspect-[4/3] bg-stone-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-6 space-y-4">
            <div className="h-8 w-3/4 bg-stone-200 rounded animate-pulse" />
            <div className="h-6 w-36 bg-stone-200 rounded animate-pulse" />
            <div className="h-24 w-full bg-stone-200 rounded animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 hover:text-teal-700 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {dict.actions.backToShop}
        </button>
        <ErrorBanner
          title={dict.storefront.loadErrorTitle}
          body={loadError}
          onRetry={() => void loadProduct()}
          retryLabel={dict.actions.retry}
        />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <EmptyState
          title={dict.pdp.productNotFound}
          body={dict.pdp.productNotFoundBody}
          action={
            <button
              type="button"
              onClick={onBackToShop}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {dict.actions.backToShop}
            </button>
          }
        />
      </div>
    );
  }

  const { product, category, variants, inventory } = detail;
  const priceSummary = computeVariantPriceSummary(
    product,
    selectedSizeOption?.variant ?? null,
  );
  const displayPricePoisha = priceSummary.displayPricePoisha;
  const discountPct = priceSummary.discountPercent;
  const activeAvailable = selectedSizeOption?.available ?? 0;
  const maxQty = getMaxOrderableQty(activeAvailable, 5);
  const canAddToBag = Boolean(selectedColor && selectedSizeOption && activeAvailable > 0);
  const wishlisted = isWishlisted(product.id);
  const productName = locale === 'bn' ? product.nameBn : product.nameEn;

  // Prefer the curated local editorial imagery so the product story stays
  // consistent across mock/API modes and never falls back to broken remote art.
  const galleryImages = getProductCardImages(product.categoryId, product.id);
  const primaryImageUrl = galleryImages.primary;
  const onPersonImageUrl = galleryImages.secondary;

  const gallerySlides = buildProductGallerySlides({
    primaryImageUrl,
    onPersonImageUrl,
    atelierImageUrl: HERO_BANNER_IMAGE,
    secondaryImageUrl: null,
  });

  const parentCategory = category.parentId
    ? categories.find((c) => c.id === category.parentId) ?? null
    : null;

  const specRows = computeProductSpecs(
    product,
    category,
    variants,
    selectedSizeOption?.variant.sku ?? null,
  );

  const deliveryDisplays = deliveryZones.map((z) => formatDeliveryZoneInfo(z, locale));

  const defaultSizeGuideTab =
    product.categoryId === 'cat-jeans'
      ? 'bottoms'
      : product.categoryId === 'cat-kids'
        ? 'kids'
        : 'tops';

  const handleOpenReturnPolicy = () => {
    setActiveInfoTab('care');
    document.getElementById('product-info-tabs')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCopyShareLink = async () => {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Clipboard permission denied inside restricted iframe; still acknowledge copy flow
      }
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  return (
    <div className="space-y-12 pb-20 md:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1 font-medium text-stone-700 hover:text-teal-700 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {dict.nav.shop}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
          {onSelectCategory ? (
            <button
              type="button"
              onClick={() =>
                parentCategory
                  ? onSelectCategory(parentCategory.slug, category.slug)
                  : onSelectCategory(category.slug, null)
              }
              className="hover:text-teal-700 transition-colors cursor-pointer"
            >
              {locale === 'bn' ? category.nameBn : category.nameEn}
            </button>
          ) : (
            <span>{locale === 'bn' ? category.nameBn : category.nameEn}</span>
          )}
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
          <span className="text-stone-900 font-medium truncate max-w-[220px] sm:max-w-xs" aria-current="page">
            {productName}
          </span>
        </nav>

        <p className="hidden sm:block text-xs text-stone-500">{product.brand}</p>
      </div>

      <section className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-6">
          <ProductGallery
            productName={productName}
            slides={gallerySlides}
            activeIndex={activeThumbIdx}
            onChangeIndex={setActiveThumbIdx}
            colorName={activeColorOption?.colorName ?? null}
            colorHex={activeColorOption?.colorHex ?? null}
          />
        </div>

        <div className="lg:col-span-6 space-y-6 bg-white border border-stone-200 rounded-xl p-6">
          <div className="space-y-2 border-b border-stone-200 pb-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-stone-500">
                  {product.brand} · {dict.pdp.fabricLabel}: {product.fabric}
                </p>
                <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">
                  {locale === 'bn' ? product.nameBn : product.nameEn}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label={
                  wishlisted ? dict.storefront.removeFromWishlist : dict.storefront.saveToWishlist
                }
                aria-pressed={wishlisted}
                className={`p-2.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  wishlisted
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-white border-stone-300 text-stone-700 hover:text-rose-600'
                }`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="flex items-baseline gap-3 pt-1 tabular-nums">
              <span className="text-2xl font-semibold text-stone-900">
                {formatPrice(displayPricePoisha)}
              </span>
              {priceSummary.compareAtPoisha !== null && (
                <span className="text-sm text-stone-400 line-through">
                  {formatPrice(priceSummary.compareAtPoisha)}
                </span>
              )}
              {discountPct !== null && (
                <span className="px-2 py-0.5 text-xs font-semibold bg-amber-600 text-white rounded">
                  -{formatCount(discountPct)}%
                </span>
              )}
            </div>

            <p className="text-sm text-stone-600 leading-relaxed pt-1">
              {locale === 'bn' ? product.descriptionBn : product.descriptionEn}
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-900">
                {dict.pdp.colorLabel}:{' '}
                <span className="font-medium text-teal-700">{selectedColor ?? '—'}</span>
              </span>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {colorOptions.map((c) => {
                const isSelected = selectedColor === c.colorName;
                const colorOutOfStock = c.totalAvailable <= 0;
                return (
                  <button
                    key={c.colorName}
                    type="button"
                    onClick={() => handleSelectColor(c.colorName)}
                    aria-pressed={isSelected}
                    title={colorOutOfStock ? `${c.colorName} — ${dict.pdp.colorOutOfStock}` : c.colorName}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700'
                        : colorOutOfStock
                          ? 'border-stone-200 bg-stone-50 text-stone-400 hover:border-stone-300'
                          : 'border-stone-300 bg-white text-stone-800 hover:border-stone-400'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border border-stone-300 shrink-0 ${
                        colorOutOfStock ? 'opacity-50' : ''
                      }`}
                      style={{ backgroundColor: c.colorHex }}
                    />
                    <span className={colorOutOfStock ? 'line-through' : ''}>{c.colorName}</span>
                    {colorOutOfStock && (
                      <span className="text-[10px] font-medium text-rose-600">
                        ({dict.pdp.colorOutOfStock})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-900">
                {dict.pdp.sizeLabel}:{' '}
                <span className="font-medium text-teal-700">{selectedSize ?? '—'}</span>
              </span>
              <button
                type="button"
                onClick={() => setSizeGuideOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" />
                {dict.actions.sizeGuide}
              </button>
            </div>

            {!selectedColor ? (
              <p className="text-xs text-stone-500">{dict.pdp.selectColorPrompt}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {sizeOptions.map((opt) => {
                  const isSelected = selectedSize === opt.size;
                  return (
                    <button
                      key={opt.variant.id}
                      type="button"
                      disabled={!opt.inStock}
                      aria-disabled={!opt.inStock}
                      aria-pressed={isSelected}
                      aria-label={
                        opt.inStock
                          ? opt.size
                          : `${opt.size} — ${dict.pdp.sizeOutOfStock}`
                      }
                      title={!opt.inStock ? dict.pdp.sizeOutOfStock : undefined}
                      onClick={() => handleSelectSize(opt.size)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        !opt.inStock
                          ? 'border-stone-200 bg-stone-100 text-stone-400 line-through opacity-60 cursor-not-allowed'
                          : isSelected
                            ? 'border-teal-700 bg-teal-700 text-white cursor-pointer'
                            : 'border-stone-300 bg-white text-stone-800 hover:border-stone-400 cursor-pointer'
                      }`}
                    >
                      {opt.size}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedSizeOption && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                <span className="font-mono text-stone-500">
                  {dict.pdp.skuLabel}: {selectedSizeOption.variant.sku}
                </span>
                {selectedSizeOption.lowStock ? (
                  <span className="font-semibold text-amber-700 tabular-nums">
                    {dict.pdp.onlyLeft.replace('{count}', formatCount(selectedSizeOption.available))}
                  </span>
                ) : (
                  <span className="font-medium text-teal-700 tabular-nums">
                    {dict.pdp.availableUnits.replace(
                      '{count}',
                      formatCount(selectedSizeOption.available),
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-stone-500">
                {dict.pdp.quantityLabel} ({dict.pdp.maxPerOrderHint})
              </span>
              <div className="inline-flex items-center border border-stone-300 rounded-lg bg-white">
                <button
                  type="button"
                  disabled={!canAddToBag || qty <= 1}
                  onClick={() => setQty((n) => Math.max(1, n - 1))}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-stone-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-semibold text-stone-900 tabular-nums">
                  {formatCount(qty)}
                </span>
                <button
                  type="button"
                  disabled={!canAddToBag || qty >= maxQty}
                  onClick={() => setQty((n) => Math.min(maxQty, n + 1))}
                  aria-label="Increase quantity"
                  className="p-2.5 text-stone-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-w-[220px] pt-4 flex flex-wrap sm:flex-nowrap gap-2.5">
              <button
                type="button"
                disabled={!canAddToBag}
                onClick={() => {
                  if (!selectedSizeOption) return;
                  addItem(selectedSizeOption.variant.sku, qty);
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              >
                <ShoppingBag className="w-4 h-4" />
                {dict.actions.addToBag}
              </button>

              {onProceedToCheckout && (
                <button
                  type="button"
                  disabled={!canAddToBag}
                  onClick={() => {
                    if (!selectedSizeOption) return;
                    addItem(selectedSizeOption.variant.sku, qty, { openDrawer: false });
                    onProceedToCheckout();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-300 hover:bg-teal-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>{dict.actions.buyNow}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {deliveryDisplays.length > 0 ? (
            <div className="border-t border-stone-200 pt-4 space-y-2.5">
              <h2 className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-teal-700" />
                {dict.pdp.deliveryOptionsTitle}
              </h2>
              <div className="space-y-1.5">
                {deliveryDisplays.map((zone) => (
                  <div
                    key={zone.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                  >
                    <span className="text-stone-700">
                      <span className="font-medium text-stone-900">{zone.label}</span>
                      {zone.eta && <span className="text-stone-500"> · {zone.eta}</span>}
                    </span>
                    <span className="tabular-nums font-medium text-stone-900">
                      {zone.feePoisha === 0
                        ? dict.cart.freeDelivery
                        : formatPrice(zone.feePoisha)}
                      {zone.freeAbovePoisha !== null && zone.freeAbovePoisha > 0 && (
                        <span className="font-normal text-stone-500">
                          {' '}
                          · {dict.pdp.freeOverHint.replace('{amount}', formatPrice(zone.freeAbovePoisha))}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-stone-600 flex items-center gap-2">
              <Truck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>
                {locale === 'bn'
                  ? 'ঢাকায় ২৪–৪৮ ঘণ্টায় হোম ডেলিভারি, ২ ঘণ্টায় আউটলেট পিকআপ · বিকাশ, SSLCommerz ও COD'
                  : 'Home delivery (24–48h) or free 2h outlet pickup · bKash, SSLCommerz & COD'}
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-600">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <button
              type="button"
              onClick={handleOpenReturnPolicy}
              className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
            >
              {dict.pdp.returnPolicyLink}
            </button>
            <span className="text-stone-500">· {dict.pdp.returnPolicySummary}</span>
          </div>

          {!canAddToBag && (
            <p className="text-xs text-amber-700 font-medium">{dict.pdp.selectSizePrompt}</p>
          )}

          <div className="border-t border-stone-200 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-teal-700" />
                {dict.pdp.outletAvailability}
              </h2>
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-teal-700 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-700" />
                    <span className="text-teal-700">{dict.actions.linkCopied}</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{dict.actions.copyLink}</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {outlets.map((outlet) => {
                const count = selectedSizeOption
                  ? getVariantAvailableStock(selectedSizeOption.variant.id, inventory, outlet.id)
                  : variants
                      .filter((v) => !selectedColor || v.colorName === selectedColor)
                      .reduce(
                        (sum, v) => sum + getVariantAvailableStock(v.id, inventory, outlet.id),
                        0,
                      );
                return (
                  <div
                    key={outlet.id}
                    className="border border-stone-200 rounded-lg px-3 py-2 bg-stone-50 space-y-0.5"
                  >
                    <p className="text-[11px] font-medium text-stone-700 truncate">
                      {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
                    </p>
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        count > 0 ? 'text-teal-700' : 'text-stone-400'
                      }`}
                    >
                      {count > 0
                        ? `${formatCount(count)} ${dict.storefront.inStock}`
                        : dict.storefront.outOfStock}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
          <h2 className="text-base font-semibold text-stone-900">{dict.pdp.specsTitle}</h2>
          <button
            type="button"
            onClick={() => setSizeGuideOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
          >
            <Ruler className="w-3.5 h-3.5" />
            {dict.actions.sizeGuide}
          </button>
        </div>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {specRows.map((row) => (
            <div key={row.labelEn} className="space-y-0.5">
              <dt className="text-stone-500">{locale === 'bn' ? row.labelBn : row.labelEn}</dt>
              <dd className={`font-medium text-stone-900 ${row.mono ? 'font-mono' : ''}`}>
                {locale === 'bn' ? row.valueBn : row.valueEn}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <ProductCareAndReviews
        key={product.id}
        product={product}
        selectedColor={selectedColor}
        selectedSize={selectedSize}
        selectedSku={selectedSizeOption?.variant.sku ?? null}
        qty={qty}
        unitPriceFormatted={formatPrice(displayPricePoisha)}
        activeTab={activeInfoTab}
        onTabChange={setActiveInfoTab}
      />

      {relatedProducts.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-stone-900">
            {dict.storefront.relatedProducts}
          </h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {relatedProducts.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onSelectProduct(rel.slug)}
                className="bg-white border border-stone-200 rounded-xl overflow-hidden text-left hover:border-stone-300 transition-colors cursor-pointer"
              >
                <div className="aspect-[4/3] bg-stone-100">
                  <ProductImageFrame
                    src={getCategoryPreviewImage(rel.categoryId)}
                    alt={locale === 'bn' ? rel.nameBn : rel.nameEn}
                  />
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-xs text-stone-500">
                    {rel.brand} · {rel.fabric}
                  </p>
                  <p className="text-sm font-semibold text-stone-900 truncate">
                    {locale === 'bn' ? rel.nameBn : rel.nameEn}
                  </p>
                  <p className="text-xs font-semibold text-teal-700 tabular-nums">
                    {formatPrice(rel.discountPricePoisha ?? rel.basePricePoisha)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {recentProducts.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-stone-900">
            {dict.storefront.recentlyViewed}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recentProducts.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectProduct(item.slug)}
                className="bg-white border border-stone-200 rounded-xl overflow-hidden text-left hover:border-stone-300 transition-colors cursor-pointer"
              >
                <div className="aspect-[4/3] bg-stone-100">
                  <ProductImageFrame
                    src={getCategoryPreviewImage(item.categoryId)}
                    alt={locale === 'bn' ? item.nameBn : item.nameEn}
                  />
                </div>
                <div className="p-3.5 space-y-1">
                  <p className="text-sm font-semibold text-stone-900 truncate">
                    {locale === 'bn' ? item.nameBn : item.nameEn}
                  </p>
                  <p className="text-xs font-medium text-teal-700 tabular-nums">
                    {formatPrice(item.discountPricePoisha ?? item.basePricePoisha)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-stone-200 px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <div className="min-w-0 shrink-0 tabular-nums">
          <p className="text-sm font-semibold text-stone-900 leading-tight">
            {formatPrice(displayPricePoisha)}
          </p>
          <p className="text-[11px] text-stone-500 truncate max-w-[96px]">
            {selectedSize ? `${selectedColor ?? ''} · ${selectedSize}` : dict.pdp.sizeLabel}
          </p>
        </div>
        <button
          type="button"
          disabled={!canAddToBag}
          onClick={() => {
            if (!selectedSizeOption) return;
            addItem(selectedSizeOption.variant.sku, qty);
          }}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          {dict.actions.addToBag}
        </button>
        {onProceedToCheckout && (
          <button
            type="button"
            disabled={!canAddToBag}
            onClick={() => {
              if (!selectedSizeOption) return;
              addItem(selectedSizeOption.variant.sku, qty, { openDrawer: false });
              onProceedToCheckout();
            }}
            className="px-3 py-2.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 rounded-lg whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {locale === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}
          </button>
        )}
      </div>

      <SizeGuideModal
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        defaultTab={defaultSizeGuideTab}
      />
    </div>
  );
}
