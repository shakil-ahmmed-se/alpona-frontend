/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { ProductFilterParams } from '../../services/repositories/interfaces';
import type { Category, Outlet, Product } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';
import { CatalogSkeletonGrid, EmptyState, ErrorBanner } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { CatalogFilters } from './CatalogFilters';
import { EditorialCampaign } from './EditorialCampaign';
import { FlashSaleStrip } from './FlashSaleStrip';
import { HeroCarousel } from './HeroCarousel';
import { LookbookEdits } from './LookbookEdits';
import { ProductCard } from './ProductCard';
import { QuickViewModal } from './QuickViewModal';
import { ShopByCategory } from './ShopByCategory';
import { isCollectionGroupSlug } from './collectionHelpers';
import { selectHomeCuratedCollections, type ProductStockInfo } from './searchAndStock';
import { useWishlist } from './WishlistContext';

export type CatalogSort = 'popular' | 'newest' | 'price_asc' | 'price_desc';

export interface CategorySelectRequest {
  topSlug: string;
  subSlug: string | null;
  /** Optional search query (header search). Clears the query when omitted. */
  query?: string;
  /** Optional sort override, e.g. `newest` for the New Arrivals nav link. */
  sort?: CatalogSort;
  /** Only show discounted products (Offers link). */
  discountedOnly?: boolean;
  /** Scroll the collection heading into view after applying (default true). */
  scrollToListing?: boolean;
  nonce: number;
}

interface CatalogViewProps {
  onSelectProduct: (slug: string) => void;
  onTrackOrder: () => void;
  onProceedToCheckout: () => void;
  selectedCategoryRequest?: CategorySelectRequest | null;
}

type HighlightTab = 'new' | 'best' | 'offers';

const PAGE_SIZE = 20;
const SNAPSHOT_PAGE_SIZE = 60;
const LOAD_MORE_ROOT_MARGIN = '600px 0px';

/** Mock-mode category slugs mapped onto the backend description keys. */
const CATEGORY_DESCRIPTION_ALIASES: Record<string, string> = {
  shirts: 'shirt',
  't-shirts': 'shirt',
  jeans: 'shirt',
  kurtis: 'kurti',
  sarees: 'saree',
  'three-piece': 'salwar-kamiz',
  accessories: 'shawl',
};

const supportsIntersectionObserver =
  typeof window !== 'undefined' && 'IntersectionObserver' in window;

function dedupeById(items: ReadonlyArray<Product>): Product[] {
  const seen = new Set<string>();
  const result: Product[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function appendUnique(previous: ReadonlyArray<Product>, incoming: ReadonlyArray<Product>): Product[] {
  const seen = new Set(previous.map((item) => item.id));
  const result = [...previous];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function hasMorePages(itemsOnPage: number, pageNumber: number, total: number): boolean {
  return itemsOnPage >= PAGE_SIZE && pageNumber * PAGE_SIZE < total;
}

function scrollToListing() {
  window.setTimeout(() => {
    document
      .getElementById('featured-collection')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 70);
}

export function CatalogView({
  onSelectProduct,
  onTrackOrder,
  onProceedToCheckout,
  selectedCategoryRequest,
}: CatalogViewProps) {
  const { locale, dict, formatCount } = useI18n();
  const { recentSlugs } = useWishlist();

  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const [highlightTab, setHighlightTab] = useState<HighlightTab>('new');
  const [cmsBanners, setCmsBanners] = useState<any[]>([]);
  const [cmsCampaigns, setCmsCampaigns] = useState<any[]>([]);

  useEffect(() => {
    const apiBase =
      (typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
      '/api/v1';
    let alive = true;
    void Promise.all([
      fetch(`${apiBase}/banners`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${apiBase}/campaigns/active`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${apiBase}/flash-sales/active`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]).then(([bannersData, campaignsData, flashSalesData]) => {
      if (!alive) return;
      if (Array.isArray(bannersData)) setCmsBanners(bannersData);
      const mergedCampaigns = [
        ...(Array.isArray(campaignsData) ? campaignsData : []),
        ...(Array.isArray(flashSalesData)
          ? flashSalesData.map((fs: any) => ({
              id: fs.id,
              name: locale === 'bn' ? fs.titleBn || fs.titleEn : fs.titleEn,
              discount_value: fs.discountPercent,
            }))
          : []),
      ];
      setCmsCampaigns(mergedCampaigns);
    });
    return () => {
      alive = false;
    };
  }, []);

  // ---- Filter state --------------------------------------------------------
  const [topCategorySlug, setTopCategorySlug] = useState('all');
  const [subCategorySlug, setSubCategorySlug] = useState('');
  const [colorFilter, setColorFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [minPriceBdt, setMinPriceBdt] = useState('');
  const [maxPriceBdt, setMaxPriceBdt] = useState('');
  const [priceRange, setPriceRange] = useState({ min: '', max: '' });
  const [inStockOnly, setInStockOnly] = useState(false);
  const [discountedOnly, setDiscountedOnly] = useState(false);
  const [sort, setSort] = useState<CatalogSort>('popular');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // ---- Listing state -------------------------------------------------------
  const [products, setProducts] = useState<Product[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [fuzzyMatched, setFuzzyMatched] = useState(false);
  const [stockByProduct, setStockByProduct] = useState<Record<string, ProductStockInfo>>({});
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // ---- Reference data ------------------------------------------------------
  const [categories, setCategories] = useState<Category[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [catalogSnapshot, setCatalogSnapshot] = useState<Product[]>([]);
  const [snapshotStock, setSnapshotStock] = useState<Record<string, ProductStockInfo>>({});

  // ---- Refs used by the infinite-scroll controller -------------------------
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestSeqRef = useRef(0);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const initialLoadingRef = useRef(true);
  const loadMoreErrorRef = useRef(false);
  const activeKeyRef = useRef<string | null>(null);

  const activeCategorySlug = subCategorySlug || topCategorySlug;

  // Debounce price inputs so typing a range does not fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const min = minPriceBdt.trim();
      const max = maxPriceBdt.trim();
      setPriceRange((prev) => (prev.min === min && prev.max === max ? prev : { min, max }));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [minPriceBdt, maxPriceBdt]);

  const listParams = useMemo<ProductFilterParams>(() => {
    const minVal = priceRange.min !== '' ? Number(priceRange.min) : undefined;
    const maxVal = priceRange.max !== '' ? Number(priceRange.max) : undefined;
    return {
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
      inStockOnly: inStockOnly || undefined,
      discountedOnly: discountedOnly || undefined,
      sort,
      query: debouncedQuery || undefined,
    };
  }, [
    activeCategorySlug,
    colorFilter,
    sizeFilter,
    priceRange,
    inStockOnly,
    discountedOnly,
    sort,
    debouncedQuery,
  ]);

  const paramsKey = useMemo(() => JSON.stringify(listParams), [listParams]);

  // ---- Reference data: categories, outlets, curated snapshot (once) --------
  useEffect(() => {
    let cancelled = false;
    void repositories.products
      .listCategories()
      .then((rows) => {
        if (!cancelled) setCategories(rows);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });
    void repositories.settings
      .listOutlets()
      .then((rows) => {
        if (!cancelled) setOutlets(rows);
      })
      .catch(() => {
        if (!cancelled) setOutlets([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void repositories.products
      .list({ page: 1, pageSize: SNAPSHOT_PAGE_SIZE, sort: 'newest' })
      .then((res) => {
        if (cancelled) return;
        setCatalogSnapshot(dedupeById(res.items));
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

  // ---- Nav / header request bridge ----------------------------------------
  useEffect(() => {
    if (!selectedCategoryRequest) return;
    setTopCategorySlug(selectedCategoryRequest.topSlug || 'all');
    setSubCategorySlug(selectedCategoryRequest.subSlug ?? '');
    setColorFilter('');
    setSizeFilter('');
    setMinPriceBdt('');
    setMaxPriceBdt('');
    setPriceRange({ min: '', max: '' });
    setInStockOnly(false);
    setDiscountedOnly(Boolean(selectedCategoryRequest.discountedOnly));
    setDebouncedQuery((selectedCategoryRequest.query ?? '').trim());
    setSort(selectedCategoryRequest.sort ?? 'popular');
    if (selectedCategoryRequest.scrollToListing === false) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById('featured-collection')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selectedCategoryRequest]);

  // ---- Initial page load (runs on every category/filter/sort/search change)
  const runInitialLoad = useCallback(
    async (params: ProductFilterParams) => {
      const seq = ++requestSeqRef.current;
      loadingMoreRef.current = false;
      initialLoadingRef.current = true;
      pageRef.current = 0;
      hasMoreRef.current = false;
      loadMoreErrorRef.current = false;

      setInitialLoading(true);
      setInitialError(null);
      setLoadingMore(false);
      setLoadMoreError(null);
      setProducts([]);
      setTotalProducts(0);
      setFuzzyMatched(false);
      setStockByProduct({});
      setHasMore(false);

      try {
        const res = await repositories.products.list({
          ...params,
          page: 1,
          pageSize: PAGE_SIZE,
        });
        if (seq !== requestSeqRef.current) return;

        const unique = dedupeById(res.items);
        setProducts(unique);
        setStockByProduct(res.stockByProduct ?? {});
        setTotalProducts(res.total);
        setFuzzyMatched(Boolean(res.fuzzyMatched));
        pageRef.current = 1;
        const more = hasMorePages(res.items.length, 1, res.total);
        hasMoreRef.current = more;
        setHasMore(more);
        initialLoadingRef.current = false;
        setInitialLoading(false);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        initialLoadingRef.current = false;
        setInitialLoading(false);
        setInitialError(err instanceof Error ? err.message : dict.storefront.loadErrorBody);
      }
    },
    [dict.storefront.loadErrorBody],
  );

  useEffect(() => {
    // Guard against duplicate starts (e.g. StrictMode double effects) for the same query.
    if (activeKeyRef.current === paramsKey) return;
    const isFirstLoad = activeKeyRef.current === null;
    activeKeyRef.current = paramsKey;

    if (!isFirstLoad) {
      // If the list just reset while the shopper was deep in the grid, bring the
      // collection heading back into view instead of leaving them near the footer.
      const listing = document.getElementById('featured-collection');
      if (listing && listing.getBoundingClientRect().top < 0) {
        listing.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
    void runInitialLoad(listParams);
  }, [paramsKey, listParams, runInitialLoad]);

  // ---- Load next page (infinite scroll) -----------------------------------
  const loadMore = useCallback(async () => {
    if (
      initialLoadingRef.current ||
      loadingMoreRef.current ||
      !hasMoreRef.current ||
      loadMoreErrorRef.current
    ) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);

    const seq = requestSeqRef.current;
    const nextPage = pageRef.current + 1;

    try {
      const res = await repositories.products.list({
        ...listParams,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });
      // A newer initial load (filter/category/sort change) superseded this request.
      if (seq !== requestSeqRef.current) return;

      setProducts((prev) => appendUnique(prev, res.items));
      setStockByProduct((prev) => ({ ...prev, ...(res.stockByProduct ?? {}) }));
      setFuzzyMatched(Boolean(res.fuzzyMatched));
      pageRef.current = nextPage;
      const more = hasMorePages(res.items.length, nextPage, res.total);
      hasMoreRef.current = more;
      setHasMore(more);
      loadingMoreRef.current = false;
      setLoadingMore(false);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      loadMoreErrorRef.current = true;
      setLoadMoreError(
        err instanceof Error ? err.message : dict.storefront.infiniteErrorBody,
      );
    }
  }, [listParams, dict.storefront.infiniteErrorBody]);

  const retryLoadMore = useCallback(() => {
    loadMoreErrorRef.current = false;
    setLoadMoreError(null);
    void loadMore();
  }, [loadMore]);

  useEffect(() => {
    if (!hasMore || initialLoading || initialError) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || !supportsIntersectionObserver) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: LOAD_MORE_ROOT_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // `products.length` re-arms the observer after each appended page so a still
    // visible sentinel immediately requests the following page.
  }, [hasMore, initialLoading, initialError, products.length, loadMore]);

  // ---- Filter drawer behaviour --------------------------------------------
  const closeFilterDrawer = useCallback(() => setFilterDrawerOpen(false), []);
  useEscapeKey(filterDrawerOpen, closeFilterDrawer);

  useEffect(() => {
    if (!filterDrawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [filterDrawerOpen]);

  // ---- Derived values ------------------------------------------------------
  const clearFacetFilters = useCallback(() => {
    setTopCategorySlug('all');
    setSubCategorySlug('');
    setColorFilter('');
    setSizeFilter('');
    setMinPriceBdt('');
    setMaxPriceBdt('');
    setPriceRange({ min: '', max: '' });
    setInStockOnly(false);
    setDiscountedOnly(false);
    setDebouncedQuery('');
  }, []);

  const resetAllFilters = useCallback(() => {
    clearFacetFilters();
    setSort('popular');
  }, [clearFacetFilters]);

  const hasActiveFilters = Boolean(
    topCategorySlug !== 'all' ||
      subCategorySlug ||
      colorFilter ||
      sizeFilter ||
      priceRange.min !== '' ||
      priceRange.max !== '' ||
      inStockOnly ||
      discountedOnly ||
      debouncedQuery,
  );

  const activeFilterCount =
    (topCategorySlug !== 'all' || subCategorySlug ? 1 : 0) +
    (colorFilter ? 1 : 0) +
    (sizeFilter ? 1 : 0) +
    (priceRange.min !== '' || priceRange.max !== '' ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (discountedOnly ? 1 : 0);

  const showHomeSections = !hasActiveFilters;

  const handleHeroCategorySelect = useCallback(
    (categorySlug: string) => {
      clearFacetFilters();
      setTopCategorySlug(categorySlug);
      scrollToListing();
    },
    [clearFacetFilters],
  );

  const handleShopNewArrivals = () => {
    clearFacetFilters();
    setDiscountedOnly(false);
    setSort('newest');
    scrollToListing();
  };

  const handleViewAllHighlights = () => {
    clearFacetFilters();
    setDiscountedOnly(highlightTab === 'offers');
    setSort(highlightTab === 'new' ? 'newest' : 'popular');
    scrollToListing();
  };

  const handleShopFlashOffers = () => {
    clearFacetFilters();
    setDiscountedOnly(true);
    setSort('popular');
    scrollToListing();
  };

  const curatedCollections = useMemo(
    () => selectHomeCuratedCollections(catalogSnapshot, 4),
    [catalogSnapshot],
  );

  const activeHighlightProducts =
    highlightTab === 'new'
      ? curatedCollections.newArrivals
      : highlightTab === 'best'
        ? curatedCollections.bestSellers
        : curatedCollections.offers;

  const recentProducts = useMemo(() => {
    if (recentSlugs.length === 0 || catalogSnapshot.length === 0) return [];
    const bySlug = new Map(catalogSnapshot.map((p) => [p.slug, p]));
    return recentSlugs
      .map((slug) => bySlug.get(slug))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
  }, [recentSlugs, catalogSnapshot]);

  const collectionMeta = useMemo(() => {
    const sf = dict.storefront;
    if (debouncedQuery) {
      return {
        eyebrow: sf.collectionEyebrow,
        title: sf.collectionSearchTitle.replace('{query}', debouncedQuery),
        body: sf.collectionSearchBody,
      };
    }
    if (subCategorySlug) {
      const cat = categories.find((c) => c.slug === subCategorySlug);
      const name = cat ? (locale === 'bn' ? cat.nameBn : cat.nameEn) : subCategorySlug;
      const descriptionKey = CATEGORY_DESCRIPTION_ALIASES[subCategorySlug] ?? subCategorySlug;
      const descriptions = sf.collectionDescriptions as Record<string, string>;
      return {
        eyebrow: isCollectionGroupSlug(topCategorySlug)
          ? dict.nav[topCategorySlug]
          : sf.collectionEyebrow,
        title: name,
        body: descriptions[descriptionKey] ?? sf.collectionAllBody,
      };
    }
    if (isCollectionGroupSlug(topCategorySlug)) {
      const map = {
        women: [sf.collectionWomenTitle, sf.collectionWomenBody],
        men: [sf.collectionMenTitle, sf.collectionMenBody],
        kids: [sf.collectionKidsTitle, sf.collectionKidsBody],
      } as const;
      const [title, body] = map[topCategorySlug];
      return { eyebrow: sf.collectionEyebrow, title, body };
    }
    if (discountedOnly) {
      return {
        eyebrow: sf.collectionEyebrow,
        title: dict.nav.sale,
        body: sf.collectionOffersBody,
      };
    }
    if (sort === 'newest') {
      return {
        eyebrow: sf.collectionEyebrow,
        title: dict.nav.newArrivals,
        body: sf.collectionNewBody,
      };
    }
    return {
      eyebrow: sf.collectionEyebrow,
      title: sf.collectionAllTitle,
      body: sf.collectionAllBody,
    };
  }, [
    debouncedQuery,
    subCategorySlug,
    topCategorySlug,
    categories,
    locale,
    dict,
    discountedOnly,
    sort,
  ]);

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (debouncedQuery) {
    activeChips.push({
      key: 'query',
      label: `${dict.nav.search}: “${debouncedQuery}”`,
      onRemove: () => setDebouncedQuery(''),
    });
  }
  if (subCategorySlug) {
    const cat = categories.find((c) => c.slug === subCategorySlug);
    const name = cat ? (locale === 'bn' ? cat.nameBn : cat.nameEn) : subCategorySlug;
    activeChips.push({
      key: 'subcategory',
      label: name,
      onRemove: () => setSubCategorySlug(''),
    });
  } else if (topCategorySlug !== 'all') {
    activeChips.push({
      key: 'collection',
      label: isCollectionGroupSlug(topCategorySlug) ? dict.nav[topCategorySlug] : topCategorySlug,
      onRemove: () => {
        setTopCategorySlug('all');
        setSubCategorySlug('');
      },
    });
  }
  if (colorFilter) {
    activeChips.push({
      key: 'color',
      label: colorFilter,
      onRemove: () => setColorFilter(''),
    });
  }
  if (sizeFilter) {
    activeChips.push({
      key: 'size',
      label: `${dict.storefront.sizeFilter}: ${sizeFilter}`,
      onRemove: () => setSizeFilter(''),
    });
  }
  if (priceRange.min !== '' || priceRange.max !== '') {
    const min = priceRange.min !== '' ? priceRange.min : '0';
    const label =
      priceRange.max !== ''
        ? `${dict.storefront.filterPrice.replace(/\s*\(.*\)/, '')}: ৳${min} – ৳${priceRange.max}`
        : `${dict.storefront.filterPrice.replace(/\s*\(.*\)/, '')}: ৳${min}+`;
    activeChips.push({
      key: 'price',
      label,
      onRemove: () => {
        setMinPriceBdt('');
        setMaxPriceBdt('');
        setPriceRange({ min: '', max: '' });
      },
    });
  }
  if (inStockOnly) {
    activeChips.push({
      key: 'inStock',
      label: dict.storefront.inStockOnly,
      onRemove: () => setInStockOnly(false),
    });
  }
  if (discountedOnly) {
    activeChips.push({
      key: 'sale',
      label: dict.storefront.discountedOnly,
      onRemove: () => setDiscountedOnly(false),
    });
  }

  const filterPanelProps = {
    categories,
    topCategorySlug,
    subCategorySlug,
    colorFilter,
    sizeFilter,
    minPriceBdt,
    maxPriceBdt,
    inStockOnly,
    discountedOnly,
    hasActiveFilters,
    onSelectCollection: (slug: string) => {
      setTopCategorySlug(slug);
      setSubCategorySlug('');
    },
    onSelectSubCategory: (slug: string) => setSubCategorySlug(slug),
    onColorChange: setColorFilter,
    onSizeChange: setSizeFilter,
    onMinPriceChange: setMinPriceBdt,
    onMaxPriceChange: setMaxPriceBdt,
    onInStockOnlyChange: setInStockOnly,
    onDiscountedOnlyChange: setDiscountedOnly,
    onReset: resetAllFilters,
  };

  const highlightTabs: ReadonlyArray<{ id: HighlightTab; label: string }> = [
    { id: 'new', label: dict.storefront.newArrivals },
    { id: 'best', label: dict.storefront.bestSellers },
    { id: 'offers', label: dict.storefront.offers },
  ];

  return (
    <div className="pb-16 sm:pb-20 lg:pb-24">
      {showHomeSections && (
        <>
          <HeroCarousel
            onSelectCategory={handleHeroCategorySelect}
            onTrackOrder={onTrackOrder}
            banners={cmsBanners}
          />
          <ShopByCategory onSelectCategory={handleHeroCategorySelect} />

          {activeHighlightProducts.length > 0 && (
            <section aria-labelledby="home-highlights-heading" className="site-container pt-16 sm:pt-20 lg:pt-24">
              <div className="flex flex-col gap-6 border-b border-ink/10 pb-1 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl space-y-2.5">
                  <p className="storefront-eyebrow text-wine">
                    {dict.storefront.highlightsEyebrow}
                  </p>
                  <h2
                    id="home-highlights-heading"
                    className="font-display text-4xl font-medium leading-[1.05] tracking-tight text-ink sm:text-5xl [text-wrap:balance]"
                  >
                    {dict.storefront.highlightsTitle}
                  </h2>
                  <p className="max-w-lg text-sm leading-relaxed text-stone-600">
                    {dict.storefront.highlightsSubtitle}
                  </p>
                </div>

                <div className="flex max-w-full items-center gap-5">
                  <div
                    role="tablist"
                    aria-label={dict.storefront.highlightsTitle}
                    className="no-scrollbar flex max-w-full items-center gap-6 overflow-x-auto"
                  >
                    {highlightTabs.map((tab) => {
                      const selected = highlightTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setHighlightTab(tab.id)}
                          className={`shrink-0 whitespace-nowrap border-b-2 pb-4 text-[11px] font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                            selected
                              ? 'border-ink text-ink'
                              : 'border-transparent text-stone-500 hover:text-ink'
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
                    className="hidden shrink-0 items-center gap-1 pb-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-wine transition-colors hover:text-ink cursor-pointer sm:inline-flex"
                  >
                    {dict.storefront.viewAll}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-9 grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 lg:grid-cols-4">
                {activeHighlightProducts.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    stockInfo={snapshotStock[product.id]}
                    onOpenProduct={onSelectProduct}
                    onQuickView={setQuickViewSlug}
                    priority={index < 2}
                  />
                ))}
              </div>

              <div className="mt-9 flex justify-center sm:hidden">
                <button
                  type="button"
                  onClick={handleViewAllHighlights}
                  className="inline-flex items-center gap-2 border border-ink/20 px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink transition-colors hover:border-ink hover:bg-ink hover:text-ivory cursor-pointer"
                >
                  {dict.storefront.viewAll}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          <div className="pt-16 sm:pt-20 lg:pt-24">
            <EditorialCampaign
              onShopNew={handleShopNewArrivals}
              onViewLookbook={() =>
                document
                  .getElementById('lookbook-heading')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            />
          </div>

          <FlashSaleStrip onShopOffers={handleShopFlashOffers} />

          <LookbookEdits onSelectCategory={handleHeroCategorySelect} />
        </>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Product listing with sidebar filters and infinite scroll          */}
      {/* ---------------------------------------------------------------- */}
      <section
        id="featured-collection"
        aria-labelledby="collection-heading"
        className={`site-container scroll-mt-24 lg:scroll-mt-28 ${
          showHomeSections ? 'pt-16 sm:pt-20 lg:pt-24' : 'pt-8 sm:pt-10 lg:pt-12'
        }`}
      >
        <div className="flex flex-col gap-6 border-b border-ink/10 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <p className="storefront-eyebrow text-wine">{collectionMeta.eyebrow}</p>
            <h2
              id="collection-heading"
              className="font-display text-4xl font-medium leading-[1.05] tracking-tight text-ink sm:text-5xl [text-wrap:balance]"
            >
              {collectionMeta.title}
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-stone-600">
              {collectionMeta.body}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!initialLoading && !initialError && (
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-stone-500 tabular-nums">
                {dict.storefront.productsCount.replace('{count}', formatCount(totalProducts))}
              </span>
            )}

            <div className="relative">
              <label htmlFor="catalog-sort" className="sr-only">
                {dict.storefront.sortLabel}
              </label>
              <select
                id="catalog-sort"
                value={sort}
                onChange={(e) => setSort(e.target.value as CatalogSort)}
                className="h-10 appearance-none border border-ink/15 bg-transparent pl-3.5 pr-9 text-xs font-medium text-ink transition-colors hover:border-ink/50 focus:border-ink focus:outline-none cursor-pointer"
              >
                <option value="popular">{dict.storefront.sortPopular}</option>
                <option value="newest">{dict.storefront.sortNewest}</option>
                <option value="price_asc">{dict.storefront.sortPriceAsc}</option>
                <option value="price_desc">{dict.storefront.sortPriceDesc}</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500"
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={filterDrawerOpen}
              className="inline-flex h-10 items-center gap-2 border border-ink/15 px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink transition-colors hover:border-ink hover:bg-ink hover:text-ivory cursor-pointer lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.storefront.filterTitle}
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-wine px-1 text-[10px] font-semibold text-white tabular-nums">
                  {formatCount(activeFilterCount)}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-x-8 gap-y-6 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="hidden lg:block" aria-label={dict.storefront.filterTitle}>
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2">
              <CatalogFilters {...filterPanelProps} />
            </div>
          </aside>

          <div className="min-w-0">
            {activeChips.length > 0 && (
              <div className="mb-6 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-stone-500">
                  {dict.storefront.activeFilters}:
                </span>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    className="inline-flex items-center gap-1.5 border border-ink/15 bg-white/60 py-1 pl-3 pr-2 text-[11px] font-medium text-ink transition-colors hover:border-ink cursor-pointer"
                  >
                    {chip.label}
                    <X className="h-3 w-3 text-stone-500" aria-hidden="true" />
                    <span className="sr-only">{dict.storefront.removeFilter}</span>
                  </button>
                ))}
              </div>
            )}

            {initialError && (
              <ErrorBanner
                title={dict.storefront.loadErrorTitle}
                body={initialError}
                onRetry={() => void runInitialLoad(listParams)}
                retryLabel={dict.actions.retry}
              />
            )}

            {initialLoading && !initialError && <CatalogSkeletonGrid count={8} />}

            {!initialLoading && !initialError && fuzzyMatched && debouncedQuery && (
              <p className="mb-5 text-xs text-stone-600" role="status">
                {dict.storefront.fuzzyNotice.replace('{query}', debouncedQuery)}
              </p>
            )}

            {!initialLoading && !initialError && products.length === 0 && (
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
                      ? 'অন্য ক্যাটাগরি বা কীওয়ার্ড দিয়ে চেষ্টা করুন।'
                      : 'Try adjusting your filters or clearing your search query.'
                }
                action={
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-wine cursor-pointer"
                  >
                    {dict.actions.resetFilters}
                  </button>
                }
              />
            )}

            {!initialError && products.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      stockInfo={stockByProduct[product.id]}
                      onOpenProduct={onSelectProduct}
                      onQuickView={setQuickViewSlug}
                    />
                  ))}
                </div>

                {/* Infinite scroll sentinel + states */}
                {hasMore && !initialLoading && (
                  <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
                )}

                {loadMoreError && (
                  <div
                    role="alert"
                    className="mt-10 flex flex-col items-center gap-3 border border-rose-200 bg-rose-50/70 px-6 py-7 text-center"
                  >
                    <p className="text-sm font-semibold text-rose-900">
                      {dict.storefront.infiniteErrorTitle}
                    </p>
                    <p className="max-w-md text-xs leading-relaxed text-rose-700">
                      {dict.storefront.infiniteErrorBody}
                    </p>
                    <button
                      type="button"
                      onClick={retryLoadMore}
                      className="mt-1 inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-wine cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {dict.storefront.infiniteRetry}
                    </button>
                  </div>
                )}

                {loadingMore && !loadMoreError && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-10 flex items-center justify-center gap-2.5 text-xs text-stone-500"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{dict.storefront.infiniteLoadingMore}</span>
                  </div>
                )}

                {!loadingMore && !hasMore && !loadMoreError && !initialLoading && (
                  <p className="mt-12 flex items-center gap-4 text-[11px] uppercase tracking-[0.16em] text-stone-500">
                    <span aria-hidden="true" className="h-px flex-1 bg-ink/10" />
                    <span className="text-center">
                      {dict.storefront.infiniteEnd.replace(
                        '{count}',
                        formatCount(products.length),
                      )}
                    </span>
                    <span aria-hidden="true" className="h-px flex-1 bg-ink/10" />
                  </p>
                )}

                {hasMore &&
                  !loadingMore &&
                  !loadMoreError &&
                  !supportsIntersectionObserver && (
                    <div className="mt-10 flex justify-center">
                      <button
                        type="button"
                        onClick={() => void loadMore()}
                        className="inline-flex items-center gap-2 border border-ink/20 px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink transition-colors hover:border-ink hover:bg-ink hover:text-ivory cursor-pointer"
                      >
                        {dict.storefront.loadMoreButton}
                      </button>
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      </section>

      {showHomeSections && recentProducts.length > 0 && (
        <section
          aria-labelledby="recently-viewed-heading"
          className="site-container pt-16 sm:pt-20 lg:pt-24"
        >
          <div className="flex items-end justify-between gap-4 border-b border-ink/10 pb-5">
            <h2
              id="recently-viewed-heading"
              className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl"
            >
              {dict.storefront.recentlyViewed}
            </h2>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 lg:grid-cols-4">
            {recentProducts.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                stockInfo={snapshotStock[item.id]}
                onOpenProduct={onSelectProduct}
                onQuickView={setQuickViewSlug}
              />
            ))}
          </div>
        </section>
      )}

      {/* Outlets */}
      <section aria-labelledby="outlets-heading" className="mt-16 bg-sand py-14 sm:mt-20 sm:py-20">
        <div className="site-container">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-2.5">
              <p className="storefront-eyebrow text-wine">{dict.storefront.outletsEyebrow}</p>
              <h2
                id="outlets-heading"
                className="font-display text-4xl font-medium leading-[1.05] tracking-tight text-ink sm:text-5xl [text-wrap:balance]"
              >
                {dict.storefront.outletsTitle}
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-stone-600">
              {dict.storefront.outletsSubtitle}
            </p>
          </div>

          <div className="mt-9 grid gap-4 md:grid-cols-3 lg:mt-12 lg:gap-6">
            {outlets.map((outlet, index) => (
              <article
                key={outlet.id}
                className="flex flex-col border border-ink/10 bg-ivory p-6 sm:p-7"
              >
                <div className="flex items-center justify-between gap-3 text-[10px] font-medium uppercase tracking-[0.2em] text-wine">
                  <span className="tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                  <span className="font-mono tracking-normal normal-case text-stone-500">
                    {outlet.code}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-2xl leading-tight text-ink sm:text-[1.75rem]">
                  {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
                </h3>
                <p className="mt-3 text-[13px] leading-relaxed text-stone-600">{outlet.address}</p>
                <div className="mt-auto space-y-1.5 border-t border-ink/10 pt-5 text-[11px] text-stone-500">
                  <p className="flex items-center justify-between gap-2">
                    <span>{outlet.district}</span>
                    <span className="text-right">{outlet.hours}</span>
                  </p>
                  <a
                    href={`tel:${outlet.phone}`}
                    className="block font-mono text-xs text-ink transition-colors hover:text-wine"
                  >
                    {outlet.phone}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Mobile filter drawer */}
      {filterDrawerOpen && (
        <div
          id="catalog-filter-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={dict.storefront.filterAndSort}
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
        >
          <div
            className="fixed inset-0 bg-ink/50 backdrop-blur-[2px]"
            onClick={closeFilterDrawer}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[90%] max-w-sm flex-col bg-ivory shadow-2xl">
            <div className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
              <span className="font-display text-2xl font-medium text-ink">
                {dict.storefront.filterAndSort}
              </span>
              <button
                type="button"
                onClick={closeFilterDrawer}
                aria-label={dict.storefront.filterClose}
                className="-mr-1 flex h-9 w-9 items-center justify-center text-stone-600 transition-colors hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-6">
              <CatalogFilters {...filterPanelProps} />
            </div>

            <div className="flex items-center gap-3 border-t border-ink/10 bg-ivory px-5 py-4">
              <button
                type="button"
                onClick={resetAllFilters}
                className="shrink-0 border border-ink/15 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink transition-colors hover:border-ink cursor-pointer"
              >
                {dict.actions.resetFilters}
              </button>
              <button
                type="button"
                onClick={closeFilterDrawer}
                className="flex-1 bg-ink px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-wine cursor-pointer"
              >
                {initialLoading || initialError
                  ? dict.storefront.filterApply
                  : dict.storefront.filterShowCount.replace(
                      '{count}',
                      formatCount(totalProducts),
                    )}
              </button>
            </div>
          </aside>
        </div>
      )}

      <QuickViewModal
        slug={quickViewSlug}
        onClose={() => setQuickViewSlug(null)}
        onOpenFullProduct={onSelectProduct}
        onProceedToCheckout={onProceedToCheckout}
      />
    </div>
  );
}
