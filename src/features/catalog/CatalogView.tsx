/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Heart, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { FlashSaleStrip } from './FlashSaleStrip';
import { HeroCarousel } from './HeroCarousel';
import { QuickViewModal } from './QuickViewModal';
import type { Category, Outlet, Product } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';
import {
  CatalogSkeletonGrid,
  EmptyState,
  ErrorBanner,
  ProductImageFrame,
} from '../../shared/ui/Primitives';
import {
  CATALOG_COLOR_FILTERS,
  CATALOG_SIZE_FILTERS,
  getCategoryPreviewImage,
  getDiscountPercent,
} from './productPreview';
import {
  selectHomeCuratedCollections,
  type ProductStockInfo,
} from './searchAndStock';
import { useWishlist } from './WishlistContext';

export interface CategorySelectRequest {
  topSlug: string;
  subSlug: string | null;
  nonce: number;
}

interface CatalogViewProps {
  onSelectProduct: (slug: string) => void;
  onTrackOrder: () => void;
  onProceedToCheckout: () => void;
  selectedCategoryRequest?: CategorySelectRequest | null;
}

type HighlightTab = 'new' | 'best' | 'offers';

const PAGE_SIZE = 12;

export function CatalogView({
  onSelectProduct,
  onTrackOrder,
  onProceedToCheckout,
  selectedCategoryRequest,
}: CatalogViewProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { isWishlisted, toggleWishlist, recentSlugs } = useWishlist();
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const [highlightTab, setHighlightTab] = useState<HighlightTab>('new');

  const [topCategorySlug, setTopCategorySlug] = useState('all');
  const [subCategorySlug, setSubCategorySlug] = useState('');
  const [colorFilter, setColorFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [minPriceBdt, setMinPriceBdt] = useState('');
  const [maxPriceBdt, setMaxPriceBdt] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [discountedOnly, setDiscountedOnly] = useState(false);
  const [sort, setSort] = useState<'popular' | 'newest' | 'price_asc' | 'price_desc'>('popular');
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [suggestionsFuzzy, setSuggestionsFuzzy] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [fuzzyMatched, setFuzzyMatched] = useState(false);
  const [stockByProduct, setStockByProduct] = useState<Record<string, ProductStockInfo>>({});
  const [catalogSnapshot, setCatalogSnapshot] = useState<Product[]>([]);
  const [snapshotStock, setSnapshotStock] = useState<Record<string, ProductStockInfo>>({});
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const activeCategorySlug = subCategorySlug || topCategorySlug;

  useEffect(() => {
    if (!selectedCategoryRequest) return;
    setTopCategorySlug(selectedCategoryRequest.topSlug);
    setSubCategorySlug(selectedCategoryRequest.subSlug ?? '');
    setSearchInput('');
    setDebouncedQuery('');
    setPage(1);
    const timer = setTimeout(() => {
      document.getElementById('featured-collection')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(timer);
  }, [selectedCategoryRequest]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!searchInput.trim()) {
      setSuggestions([]);
      setSuggestionsFuzzy(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await repositories.products.list({
          query: searchInput.trim(),
          sort: 'popular',
          page: 1,
          pageSize: 5,
        });
        if (!cancelled) {
          setSuggestions(res.items);
          setSuggestionsFuzzy(Boolean(res.fuzzyMatched));
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setSuggestionsFuzzy(false);
        }
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const minVal = minPriceBdt.trim() ? Number(minPriceBdt) : undefined;
    const maxVal = maxPriceBdt.trim() ? Number(maxPriceBdt) : undefined;

    try {
      const [prodRes, catRes, outletRes] = await Promise.all([
        repositories.products.list({
          categorySlug: activeCategorySlug,
          color: colorFilter || undefined,
          size: sizeFilter || undefined,
          minPricePoisha:
            minVal !== undefined && !Number.isNaN(minVal) && minVal >= 0
              ? toPoisha(minVal)
              : undefined,
          maxPricePoisha:
            maxVal !== undefined && !Number.isNaN(maxVal) && maxVal >= 0
              ? toPoisha(maxVal)
              : undefined,
          inStockOnly,
          discountedOnly,
          sort,
          query: debouncedQuery || undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
        repositories.products.listCategories(),
        repositories.settings.listOutlets(),
      ]);
      setProducts(prodRes.items);
      setTotalProducts(prodRes.total);
      setFuzzyMatched(Boolean(prodRes.fuzzyMatched));
      setStockByProduct(prodRes.stockByProduct ?? {});
      setCategories(catRes);
      setOutlets(outletRes);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : dict.storefront.loadErrorBody);
    } finally {
      setLoading(false);
    }
  }, [
    activeCategorySlug,
    colorFilter,
    sizeFilter,
    minPriceBdt,
    maxPriceBdt,
    inStockOnly,
    discountedOnly,
    sort,
    debouncedQuery,
    page,
    dict.storefront.loadErrorBody,
  ]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    let cancelled = false;
    void repositories.products
      .list({ page: 1, pageSize: 60, sort: 'newest' })
      .then((res) => {
        if (cancelled) return;
        setCatalogSnapshot(res.items);
        setSnapshotStock(res.stockByProduct ?? {});
      })
      .catch(() => {
        if (!cancelled) {
          setCatalogSnapshot([]);
          setSnapshotStock({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (recentSlugs.length === 0 || catalogSnapshot.length === 0) {
      setRecentProducts([]);
      return;
    }
    const bySlug = new Map(catalogSnapshot.map((p) => [p.slug, p]));
    const matched = recentSlugs
      .map((slug) => bySlug.get(slug))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
    setRecentProducts(matched);
  }, [recentSlugs, catalogSnapshot]);

  const topCategories = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories],
  );

  const subCategories = useMemo(() => {
    if (topCategorySlug === 'all') {
      return categories.filter((c) => c.parentId !== null);
    }
    const parent = categories.find((c) => c.slug === topCategorySlug);
    if (!parent) return [];
    return categories.filter((c) => c.parentId === parent.id);
  }, [categories, topCategorySlug]);

  const totalPages = Math.max(1, Math.ceil(totalProducts / PAGE_SIZE));

  const hasActiveFilters = Boolean(
    topCategorySlug !== 'all' ||
      subCategorySlug ||
      colorFilter ||
      sizeFilter ||
      minPriceBdt ||
      maxPriceBdt ||
      inStockOnly ||
      discountedOnly ||
      searchInput,
  );

  const resetAllFilters = () => {
    setTopCategorySlug('all');
    setSubCategorySlug('');
    setColorFilter('');
    setSizeFilter('');
    setMinPriceBdt('');
    setMaxPriceBdt('');
    setInStockOnly(false);
    setDiscountedOnly(false);
    setSearchInput('');
    setDebouncedQuery('');
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    document.getElementById('featured-collection')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleHeroCategorySelect = useCallback((categorySlug: string) => {
    setTopCategorySlug(categorySlug);
    setSubCategorySlug('');
    setPage(1);
    document.getElementById('featured-collection')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const curatedCollections = useMemo(
    () =>
      selectHomeCuratedCollections(catalogSnapshot, 4, (p) =>
        getCategoryPreviewImage(p.categoryId),
      ),
    [catalogSnapshot],
  );

  const activeHighlightProducts =
    highlightTab === 'new'
      ? curatedCollections.newArrivals
      : highlightTab === 'best'
        ? curatedCollections.bestSellers
        : curatedCollections.offers;

  const handleViewAllHighlights = () => {
    setTopCategorySlug('all');
    setSubCategorySlug('');
    setColorFilter('');
    setSizeFilter('');
    setMinPriceBdt('');
    setMaxPriceBdt('');
    setInStockOnly(false);
    setSearchInput('');
    setDebouncedQuery('');
    if (highlightTab === 'offers') {
      setDiscountedOnly(true);
      setSort('popular');
    } else if (highlightTab === 'new') {
      setDiscountedOnly(false);
      setSort('newest');
    } else {
      setDiscountedOnly(false);
      setSort('popular');
    }
    setPage(1);
    document.getElementById('featured-collection')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleShopFlashOffers = () => {
    setTopCategorySlug('all');
    setSubCategorySlug('');
    setColorFilter('');
    setSizeFilter('');
    setMinPriceBdt('');
    setMaxPriceBdt('');
    setInStockOnly(false);
    setSearchInput('');
    setDebouncedQuery('');
    setDiscountedOnly(true);
    setSort('popular');
    setPage(1);
    document.getElementById('featured-collection')?.scrollIntoView({ behavior: 'smooth' });
  };

  const renderStockLine = (productId: string, source: Record<string, ProductStockInfo>) => {
    const info = source[productId];
    if (!info) return null;
    if (info.status === 'out_of_stock') {
      return (
        <span className="text-[11px] font-medium text-rose-700 whitespace-nowrap">
          {dict.storefront.outOfStock}
        </span>
      );
    }
    if (info.status === 'low_stock') {
      return (
        <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap tabular-nums">
          {dict.storefront.lowStock.replace('{count}', formatCount(info.available))}
        </span>
      );
    }
    return (
      <span className="text-[11px] font-medium text-teal-700 whitespace-nowrap">
        {dict.storefront.inStock}
      </span>
    );
  };

  return (
    <div className="space-y-14">
      <HeroCarousel
        onSelectCategory={handleHeroCategorySelect}
        onTrackOrder={onTrackOrder}
      />

      {!hasActiveFilters && <FlashSaleStrip onShopOffers={handleShopFlashOffers} />}

      {!hasActiveFilters && activeHighlightProducts.length > 0 && (
        <section aria-labelledby="home-highlights-heading" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
            <h2 id="home-highlights-heading" className="text-xl font-semibold text-stone-900">
              {dict.storefront.highlightsTitle}
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="tablist"
                aria-label={dict.storefront.highlightsTitle}
                className="flex items-center gap-1 bg-stone-100 p-1 rounded-lg"
              >
                {(
                  [
                    { id: 'new', label: dict.storefront.newArrivals },
                    { id: 'best', label: dict.storefront.bestSellers },
                    { id: 'offers', label: dict.storefront.offers },
                  ] as const
                ).map((tab) => {
                  const selected = highlightTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setHighlightTab(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selected
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleViewAllHighlights}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {dict.storefront.viewAll}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {activeHighlightProducts.map((product) => {
              const displayPrice = product.discountPricePoisha ?? product.basePricePoisha;
              const discountPct = getDiscountPercent(
                product.basePricePoisha,
                product.discountPricePoisha,
              );
              const imgSrc = getCategoryPreviewImage(product.categoryId);
              const saved = isWishlisted(product.id);
              return (
                <article
                  key={product.id}
                  className="group bg-white border border-stone-200 rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product.slug)}
                      className="w-full h-full block cursor-pointer text-left"
                    >
                      <ProductImageFrame
                        src={imgSrc}
                        alt={locale === 'bn' ? product.nameBn : product.nameEn}
                        className="transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </button>
                    {discountPct !== null && (
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 text-[11px] font-semibold bg-amber-600 text-white rounded tabular-nums">
                        -{formatCount(discountPct)}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleWishlist(product.id)}
                      aria-label={
                        saved ? dict.storefront.removeFromWishlist : dict.storefront.saveToWishlist
                      }
                      aria-pressed={saved}
                      className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        saved
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'bg-white/95 border-stone-200 text-stone-700 hover:text-rose-600'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product.slug)}
                      className="space-y-1 text-left w-full cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-stone-500 truncate">{product.brand}</span>
                        {renderStockLine(product.id, snapshotStock)}
                      </div>
                      <h3 className="text-sm font-semibold text-stone-900 line-clamp-1 group-hover:text-teal-700 transition-colors">
                        {locale === 'bn' ? product.nameBn : product.nameEn}
                      </h3>
                    </button>
                    <div className="flex items-center justify-between gap-2 pt-1 tabular-nums">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-sm font-semibold text-stone-900">
                          {formatPrice(displayPrice)}
                        </span>
                        {product.discountPricePoisha !== null && (
                          <span className="text-[11px] text-stone-400 line-through">
                            {formatPrice(product.basePricePoisha)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuickViewSlug(product.slug)}
                        aria-label={`${dict.actions.quickView}: ${locale === 'bn' ? product.nameBn : product.nameEn}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-teal-800 bg-stone-50 border border-stone-200 hover:border-teal-700 hover:bg-teal-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        {dict.actions.quickView}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section id="featured-collection" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-stone-900">
              {dict.storefront.featuredTitle}
            </h2>
            <p className="text-xs text-stone-500 tabular-nums">
              {formatCount(totalProducts)}{' '}
              {locale === 'bn' ? 'টি পণ্য পাওয়া গেছে' : 'products across 3 outlets'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div ref={searchBoxRef} className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search catalog"
                value={searchInput}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder={dict.storefront.searchPlaceholder}
                className="pl-9 pr-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 w-64"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div
                  role="listbox"
                  aria-label={dict.storefront.suggestionsTitle}
                  className="absolute right-0 mt-1.5 w-80 bg-white border border-stone-200 rounded-xl shadow-lg z-30 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-stone-100 text-[11px] font-medium text-stone-500">
                    {suggestionsFuzzy
                      ? `${dict.storefront.suggestionsFuzzyTitle} "${searchInput.trim()}"`
                      : dict.storefront.suggestionsTitle}
                  </div>
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setShowSuggestions(false);
                        onSelectProduct(s.slug);
                      }}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {locale === 'bn' ? s.nameBn : s.nameEn}
                        </p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {s.brand} · {s.fabric}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-teal-700 tabular-nums shrink-0">
                        {formatPrice(s.discountPricePoisha ?? s.basePricePoisha)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="catalog-sort" className="sr-only">
                {dict.storefront.sortLabel}
              </label>
              <select
                id="catalog-sort"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as typeof sort);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer"
              >
                <option value="popular">{dict.storefront.sortPopular}</option>
                <option value="newest">{dict.storefront.sortNewest}</option>
                <option value="price_asc">{dict.storefront.sortPriceAsc}</option>
                <option value="price_desc">{dict.storefront.sortPriceDesc}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {locale === 'bn' ? 'ফিল্টার' : 'Filters'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setTopCategorySlug('all');
                setSubCategorySlug('');
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                topCategorySlug === 'all' && !subCategorySlug
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {dict.storefront.allCategories}
            </button>
            {topCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setTopCategorySlug(cat.slug);
                  setSubCategorySlug('');
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  topCategorySlug === cat.slug
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {locale === 'bn' ? cat.nameBn : cat.nameEn}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-stone-300 text-teal-700 focus:ring-teal-700"
              />
              {dict.storefront.inStockOnly}
            </label>

            <label className="inline-flex items-center gap-2 text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={discountedOnly}
                onChange={(e) => {
                  setDiscountedOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-stone-300 text-teal-700 focus:ring-teal-700"
              />
              {dict.storefront.discountedOnly}
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                {dict.actions.resetFilters}
              </button>
            )}
          </div>
        </div>

        {filtersExpanded && (
          <div className="bg-white border border-stone-200 rounded-xl p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="filter-subcat" className="block text-xs font-medium text-stone-600">
                {dict.storefront.subCategory}
              </label>
              <select
                id="filter-subcat"
                value={subCategorySlug}
                onChange={(e) => {
                  setSubCategorySlug(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value="">{dict.storefront.allSubCategories}</option>
                {subCategories.map((sc) => (
                  <option key={sc.id} value={sc.slug}>
                    {locale === 'bn' ? sc.nameBn : sc.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-color" className="block text-xs font-medium text-stone-600">
                {dict.storefront.colorFilter}
              </label>
              <select
                id="filter-color"
                value={colorFilter}
                onChange={(e) => {
                  setColorFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value="">{dict.storefront.allColors}</option>
                {CATALOG_COLOR_FILTERS.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-size" className="block text-xs font-medium text-stone-600">
                {dict.storefront.sizeFilter}
              </label>
              <select
                id="filter-size"
                value={sizeFilter}
                onChange={(e) => {
                  setSizeFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value="">{dict.storefront.allSizes}</option>
                {CATALOG_SIZE_FILTERS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-min-price" className="block text-xs font-medium text-stone-600">
                {dict.storefront.minPrice}
              </label>
              <input
                id="filter-min-price"
                type="number"
                min={0}
                value={minPriceBdt}
                onChange={(e) => {
                  setMinPriceBdt(e.target.value);
                  setPage(1);
                }}
                placeholder="500"
                className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-max-price" className="block text-xs font-medium text-stone-600">
                {dict.storefront.maxPrice}
              </label>
              <input
                id="filter-max-price"
                type="number"
                min={0}
                value={maxPriceBdt}
                onChange={(e) => {
                  setMaxPriceBdt(e.target.value);
                  setPage(1);
                }}
                placeholder="9000"
                className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>
        )}

        {loadError && (
          <ErrorBanner
            title={dict.storefront.loadErrorTitle}
            body={loadError}
            onRetry={() => void loadCatalog()}
            retryLabel={dict.actions.retry}
          />
        )}

        {loading && !loadError && <CatalogSkeletonGrid count={6} />}

        {!loading && !loadError && fuzzyMatched && debouncedQuery && (
          <p className="text-xs text-stone-600">
            {dict.storefront.fuzzyNotice.replace('{query}', debouncedQuery)}
          </p>
        )}

        {!loading && !loadError && products.length === 0 && (
          <EmptyState
            title={
              debouncedQuery
                ? dict.storefront.emptySearchTitle.replace('{query}', debouncedQuery)
                : dict.storefront.emptyProducts
            }
            body={
              debouncedQuery
                ? dict.storefront.emptySearchBody
                : locale === 'bn'
                  ? 'অন্য ক্যাটাগরি বা কীওয়ার্ড দিয়ে চেষ্টা করুন।'
                  : 'Try adjusting your filters or clearing your search query.'
            }
            action={
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
              >
                {dict.actions.resetFilters}
              </button>
            }
          />
        )}

        {!loading && !loadError && products.length > 0 && (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => {
                const displayPrice = product.discountPricePoisha ?? product.basePricePoisha;
                const discountPct = getDiscountPercent(
                  product.basePricePoisha,
                  product.discountPricePoisha,
                );
                const imgSrc = getCategoryPreviewImage(product.categoryId);
                const saved = isWishlisted(product.id);
                return (
                  <article
                    key={product.id}
                    className="group bg-white border border-stone-200 rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product.slug)}
                        className="w-full h-full block cursor-pointer text-left"
                      >
                        <ProductImageFrame
                          src={imgSrc}
                          alt={locale === 'bn' ? product.nameBn : product.nameEn}
                          className="transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </button>

                      {discountPct !== null && (
                        <span className="absolute top-3 left-3 px-2 py-0.5 text-[11px] font-semibold bg-amber-600 text-white rounded tabular-nums">
                          -{formatCount(discountPct)}%
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleWishlist(product.id)}
                        aria-label={
                          saved ? dict.storefront.removeFromWishlist : dict.storefront.saveToWishlist
                        }
                        aria-pressed={saved}
                        className={`absolute top-3 right-3 p-2 rounded-lg border transition-colors cursor-pointer ${
                          saved
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-white/95 border-stone-200 text-stone-700 hover:text-rose-600'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                      <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product.slug)}
                          className="space-y-1 text-left w-full cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-stone-500 truncate">
                              {product.brand} · {product.fabric}
                            </span>
                            {renderStockLine(product.id, stockByProduct)}
                          </div>
                          <h3 className="text-base font-semibold text-stone-900 line-clamp-1 group-hover:text-teal-700 transition-colors">
                            {locale === 'bn' ? product.nameBn : product.nameEn}
                          </h3>
                        </button>

                        <div className="flex items-center justify-between gap-2 pt-2 tabular-nums">
                          <div className="flex items-baseline gap-2">
                            <span className="text-sm font-semibold text-stone-900">
                              {formatPrice(displayPrice)}
                            </span>
                            {product.discountPricePoisha !== null && (
                              <span className="text-xs text-stone-400 line-through">
                                {formatPrice(product.basePricePoisha)}
                              </span>
                            )}
                            <span className="text-xs text-stone-500">★ {product.rating.toFixed(1)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setQuickViewSlug(product.slug)}
                            aria-label={`${dict.actions.quickView}: ${locale === 'bn' ? product.nameBn : product.nameEn}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-stone-50 border border-stone-200 hover:border-teal-700 hover:bg-teal-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            {dict.actions.quickView}
                          </button>
                        </div>
                      </div>
                    </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-stone-200 pt-5">
                <p className="text-xs text-stone-500 tabular-nums">
                  {dict.storefront.pageOf
                    .replace('{page}', formatCount(page))
                    .replace('{total}', formatCount(totalPages))}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => handlePageChange(page - 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-stone-300 rounded-lg disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:border-stone-400"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    {dict.storefront.prevPage}
                  </button>
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pNum = idx + 1;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => handlePageChange(pNum)}
                        aria-current={page === pNum ? 'page' : undefined}
                        className={`w-8 h-8 text-xs font-medium rounded-lg border tabular-nums cursor-pointer ${
                          page === pNum
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-stone-300 text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        {formatCount(pNum)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => handlePageChange(page + 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-stone-300 rounded-lg disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:border-stone-400"
                  >
                    {dict.storefront.nextPage}
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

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

      <section className="space-y-5">
        <h2 className="text-xl font-semibold text-stone-900">{dict.storefront.outletsTitle}</h2>
        <div className="grid gap-6 md:grid-cols-3">
          {outlets.map((outlet) => (
            <div key={outlet.id} className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
              <p className="text-xs font-mono text-teal-700">
                {outlet.district} · {outlet.code}
              </p>
              <h3 className="text-base font-semibold text-stone-900">
                {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">{outlet.address}</p>
              <p className="text-xs text-stone-500 pt-1">
                {outlet.hours} · <span className="font-mono">{outlet.phone}</span>
              </p>
            </div>
          ))}
        </div>
      </section>
      <QuickViewModal
        slug={quickViewSlug}
        onClose={() => setQuickViewSlug(null)}
        onOpenFullProduct={onSelectProduct}
        onProceedToCheckout={onProceedToCheckout}
      />
    </div>
  );
}
