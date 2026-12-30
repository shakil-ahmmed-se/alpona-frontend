/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './app/authContext';
import { I18nProvider, useI18n } from './app/i18n';
import {
  isLegacyOAuthHash,
  parseLocationToRoute,
  type ResolvedAppRoute,
  type SupportPageSlug,
} from './features/auth-rbac/authHelpers';
import { FacebookBrandIcon } from './features/auth-rbac/BrandIcons';
import { CartProvider, useCart } from './features/cart/CartContext';
import { CartDrawer } from './features/cart/CartDrawer';
import {
  CatalogView,
  type CatalogSort,
  type CategorySelectRequest,
} from './features/catalog/CatalogView';
import { PromotionalPopup } from './features/catalog/PromotionalPopup';
import { ProductDetailView } from './features/catalog/ProductDetailView';
import { isValidNewsletterEmail } from './features/catalog/seoAndGrowthHelpers';
import { WishlistProvider, useWishlist } from './features/catalog/WishlistContext';
import {
  COLLECTION_GROUP_SLUGS,
  getBrowsableCategories,
  getCategoriesForGroup,
  type CollectionGroupSlug,
} from './features/catalog/collectionHelpers';
import { getCategoryPreviewImage } from './features/catalog/productPreview';
import { FloatingSupportWidget } from './features/trust/FloatingSupportWidget';
import { SUPPORT_CHANNELS } from './features/trust/trustContent';
import { repositories } from './services/repositories';
import { useEscapeKey } from './shared/hooks/useEscapeKey';
import { Role, type Category, type Product } from './shared/types/domain';
import { AppErrorBoundary } from './shared/ui/AppErrorBoundary';
import { ProductImageFrame } from './shared/ui/Primitives';
import { ToastProvider, useToast } from './shared/ui/ToastProvider';

const BackOfficeShell = lazy(() =>
  import('./app/BackOfficeShell').then((m) => ({ default: m.BackOfficeShell })),
);
const AuthView = lazy(() =>
  import('./features/auth-rbac/AuthView').then((m) => ({ default: m.AuthView })),
);
const WishlistView = lazy(() =>
  import('./features/catalog/WishlistView').then((m) => ({ default: m.WishlistView })),
);
const CheckoutView = lazy(() =>
  import('./features/checkout/CheckoutView').then((m) => ({ default: m.CheckoutView })),
);
const OrderTrackingView = lazy(() =>
  import('./features/checkout/OrderTrackingView').then((m) => ({ default: m.OrderTrackingView })),
);
const SupportPagesView = lazy(() =>
  import('./features/trust/SupportPagesView').then((m) => ({ default: m.SupportPagesView })),
);
const NotFoundView = lazy(() =>
  import('./shared/ui/NotFoundView').then((m) => ({ default: m.NotFoundView })),
);

type MegaMenuId = CollectionGroupSlug | 'collections';

const TRENDING_SEARCH_TERMS = ['Panjabi', 'Jamdani', 'Kurti', 'Saree', 'Kids'] as const;

const MEGA_PROMOS: Record<
  CollectionGroupSlug,
  {
    imageUrl: string;
    imagePosition: string;
    titleKey: 'categoryWomenTitle' | 'categoryMenTitle' | 'categoryKidsTitle';
    bodyKey: 'categoryWomenBody' | 'categoryMenBody' | 'categoryKidsBody';
  }
> = {
  women: {
    imageUrl: '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
    imagePosition: '50% 20%',
    titleKey: 'categoryWomenTitle',
    bodyKey: 'categoryWomenBody',
  },
  men: {
    imageUrl: '/src/assets/images/mens_panjabi_fit_1797936690205.jpg',
    imagePosition: '50% 16%',
    titleKey: 'categoryMenTitle',
    bodyKey: 'categoryMenBody',
  },
  kids: {
    imageUrl: '/src/assets/images/kids_cotton_fit_1797936701593.jpg',
    imagePosition: '50% 20%',
    titleKey: 'categoryKidsTitle',
    bodyKey: 'categoryKidsBody',
  },
};

function RouteLoadingFallback() {
  return (
    <div className="space-y-4 py-6" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-48 bg-stone-200 rounded animate-pulse" />
      <div className="h-4 w-80 max-w-full bg-stone-200 rounded animate-pulse" />
      <div className="grid gap-4 sm:grid-cols-2 pt-2">
        <div className="h-48 bg-stone-200 rounded-xl animate-pulse" />
        <div className="h-48 bg-stone-200 rounded-xl animate-pulse" />
      </div>
    </div>
  );
}

function readInitialLocation() {
  if (typeof window === 'undefined') {
    return parseLocationToRoute('/', '');
  }
  return parseLocationToRoute(window.location.pathname, window.location.search);
}

interface CollectionNavOptions {
  sort?: CatalogSort;
  query?: string;
  discountedOnly?: boolean;
  scrollToListing?: boolean;
}

function AppShell() {
  const initialLocation = useMemo(() => readInitialLocation(), []);
  const [route, setRoute] = useState<ResolvedAppRoute>(initialLocation.route);
  const [productSlug, setProductSlug] = useState<string | null>(initialLocation.productSlug);
  const [variantColor, setVariantColor] = useState<string | null>(initialLocation.color);
  const [variantSize, setVariantSize] = useState<string | null>(initialLocation.size);
  const [supportPage, setSupportPage] = useState<SupportPageSlug>(
    initialLocation.supportPage ?? 'contact',
  );
  const [backofficeTab, setBackofficeTab] = useState<string | null>(initialLocation.backofficeTab);
  const [trackTarget, setTrackTarget] = useState<{
    orderNumber: string | null;
    phone: string | null;
  }>({ orderNumber: null, phone: null });
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryRequest, setCategoryRequest] = useState<CategorySelectRequest | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<
    'idle' | 'saving' | 'saved' | 'duplicate' | 'invalid' | 'error'
  >('idle');

  // Header navigation surfaces
  const [openMega, setOpenMega] = useState<MegaMenuId | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState<Product[]>([]);
  const [searchFuzzy, setSearchFuzzy] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileGroupOpen, setMobileGroupOpen] = useState<CollectionGroupSlug | null>(null);
  const [condensed, setCondensed] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { session, loading: authLoading } = useAuth();
  const { locale, dict, toggleLocale, formatCount, formatPrice } = useI18n();
  const { totalUnits, setDrawerOpen, lastRemoved, undoRemove, dismissUndo } = useCart();
  const { wishlistIds } = useWishlist();
  const { toast } = useToast();

  const isStaff = Boolean(session && session.user.role !== Role.Customer);
  const legacyHashHandledRef = useRef(false);
  const [legacyHashWelcomePending, setLegacyHashWelcomePending] = useState(false);

  // Facebook appends the legacy `#_=_` fragment to its OAuth redirect. When the
  // browser lands on the SPA root with only that fragment, strip it so the URL
  // stays clean and show a one-time welcome confirmation once the session loads.
  useEffect(() => {
    if (legacyHashHandledRef.current || typeof window === 'undefined') return;
    legacyHashHandledRef.current = true;
    if (!isLegacyOAuthHash(window.location.hash)) return;
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${window.location.search}`,
    );
    setLegacyHashWelcomePending(true);
  }, []);

  useEffect(() => {
    if (!legacyHashWelcomePending || authLoading) return;
    setLegacyHashWelcomePending(false);
    if (!session) return;
    toast({
      tone: 'success',
      title: dict.auth.facebookSuccessTitle,
      description: dict.auth.welcomeBack.replace('{name}', session.user.name),
      icon: <FacebookBrandIcon className="h-4 w-4" />,
    });
  }, [authLoading, dict.auth, legacyHashWelcomePending, session, toast]);

  // ---- Escape + outside click + scroll state -------------------------------
  const closeHeaderOverlays = useCallback(() => {
    setOpenMega(null);
    setSearchOpen(false);
    setMobileMenuOpen(false);
  }, []);

  useEscapeKey(openMega !== null || searchOpen || mobileMenuOpen, closeHeaderOverlays);

  useEffect(() => {
    if (!openMega && !searchOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMega(null);
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [openMega, searchOpen]);

  useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Lock page scroll behind the mobile drawer.
  useEffect(() => {
    if (!mobileMenuOpen) {
      setMobileGroupOpen(null);
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  // Close overlays whenever the route changes (including popstate).
  useEffect(() => {
    setOpenMega(null);
    setSearchOpen(false);
    setMobileMenuOpen(false);
    setSearchQuery('');
    setSearchSuggestions([]);
    setSearchFuzzy(false);
    setSearchLoading(false);
  }, [route, productSlug]);

  // ---- Reference data: category tree ---------------------------------------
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
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- Header search: focus + live suggestions ------------------------------
  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchSuggestions([]);
      setSearchFuzzy(false);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await repositories.products.list({
          query: q,
          sort: 'popular',
          page: 1,
          pageSize: 5,
        });
        if (!cancelled) {
          setSearchSuggestions(res.items);
          setSearchFuzzy(Boolean(res.fuzzyMatched));
        }
      } catch {
        if (!cancelled) {
          setSearchSuggestions([]);
          setSearchFuzzy(false);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  const openSearch = useCallback(() => {
    setOpenMega(null);
    setMobileMenuOpen(false);
    setSearchOpen(true);
  }, []);

  // ---- Navigation helpers --------------------------------------------------
  const goToShopTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearProductUrlParams = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.pathname = '/';
    for (const key of [
      'product',
      'color',
      'size',
      'page',
      'payment',
      'orderId',
      'resultToken',
      'google_code',
      'google_error',
      'facebook_code',
      'facebook_error',
    ]) {
      url.searchParams.delete(key);
    }
    if (isLegacyOAuthHash(url.hash)) url.hash = '';
    window.history.replaceState({}, '', url.toString());
  }, []);

  const goToCollection = useCallback(
    (topSlug: string, subSlug: string | null = null, options: CollectionNavOptions = {}) => {
      clearProductUrlParams();
      setProductSlug(null);
      setVariantColor(null);
      setVariantSize(null);
      setOpenMega(null);
      setSearchOpen(false);
      setMobileMenuOpen(false);
      setRoute('shop');
      setCategoryRequest({
        topSlug,
        subSlug,
        ...(options.sort ? { sort: options.sort } : {}),
        ...(options.query !== undefined ? { query: options.query } : {}),
        ...(options.discountedOnly ? { discountedOnly: true } : {}),
        ...(options.scrollToListing === false ? { scrollToListing: false } : {}),
        nonce: Date.now(),
      });
    },
    [clearProductUrlParams],
  );

  const navigateRoute = useCallback(
    (next: Exclude<ResolvedAppRoute, 'product' | 'support' | 'not-found'>) => {
      clearProductUrlParams();
      setProductSlug(null);
      setVariantColor(null);
      setVariantSize(null);
      setOpenMega(null);
      setSearchOpen(false);
      setMobileMenuOpen(false);
      setRoute(next);
      if (typeof window !== 'undefined') {
        const pathMap: Record<string, string> = {
          shop: '/',
          wishlist: '/wishlist',
          checkout: '/checkout',
          track: '/track-order',
          auth: '/auth',
          backoffice: '/backoffice',
        };
        const targetPath = pathMap[next];
        if (targetPath && window.location.pathname !== targetPath) {
          window.history.pushState({}, '', targetPath);
        }
      }
      goToShopTop();
    },
    [clearProductUrlParams, goToShopTop],
  );

  const goHome = useCallback(() => {
    goToCollection('all', null, { scrollToListing: false });
    goToShopTop();
  }, [goToCollection, goToShopTop]);

  const openSupportPage = useCallback((page: SupportPageSlug) => {
    setSupportPage(page);
    setProductSlug(null);
    setVariantColor(null);
    setVariantSize(null);
    setOpenMega(null);
    setSearchOpen(false);
    setMobileMenuOpen(false);
    setRoute('support');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.pathname = '/';
      url.searchParams.delete('product');
      url.searchParams.delete('color');
      url.searchParams.delete('size');
      url.searchParams.set('page', page);
      window.history.pushState({}, '', url.toString());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectNavCategory = useCallback(
    (topSlug: string, subSlug: string | null = null) => {
      goToCollection(topSlug, subSlug);
    },
    [goToCollection],
  );

  const handleNavNewArrivals = useCallback(() => {
    goToCollection('all', null, { sort: 'newest' });
  }, [goToCollection]);

  const handleNavOffers = useCallback(() => {
    goToCollection('all', null, { discountedOnly: true });
  }, [goToCollection]);

  const handleSearchSubmit = useCallback(
    (rawQuery: string) => {
      const q = rawQuery.trim();
      setSearchOpen(false);
      setSearchQuery('');
      setSearchSuggestions([]);
      if (!q) return;
      goToCollection('all', null, { query: q });
    },
    [goToCollection],
  );

  const openProduct = useCallback((slug: string) => {
    if (!slug) return;
    setProductSlug(slug);
    setVariantColor(null);
    setVariantSize(null);
    setOpenMega(null);
    setSearchOpen(false);
    setMobileMenuOpen(false);
    setRoute('product');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.pathname = `/products/${encodeURIComponent(slug)}`;
      url.searchParams.delete('page');
      url.searchParams.delete('product');
      url.searchParams.delete('color');
      url.searchParams.delete('size');
      window.history.pushState({}, '', url.toString());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const syncProductQuery = useCallback(
    (slug: string, color: string | null, size: string | null) => {
      if (typeof window === 'undefined' || !slug) return;
      const url = new URL(window.location.href);
      url.pathname = `/products/${encodeURIComponent(slug)}`;
      url.searchParams.delete('product');
      if (color) {
        url.searchParams.set('color', color);
      } else {
        url.searchParams.delete('color');
      }
      if (size) {
        url.searchParams.set('size', size);
      } else {
        url.searchParams.delete('size');
      }
      window.history.replaceState({}, '', url.toString());
    },
    [],
  );

  const handleTrackOrder = useCallback(
    (orderNumber: string, phone: string) => {
      setTrackTarget({ orderNumber, phone });
      navigateRoute('track');
    },
    [navigateRoute],
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = readInitialLocation();
      setRoute(parsed.route);
      setProductSlug(parsed.productSlug);
      setVariantColor(parsed.color);
      setVariantSize(parsed.size);
      if (parsed.supportPage) {
        setSupportPage(parsed.supportPage);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const megaNavItems: ReadonlyArray<{ id: MegaMenuId; label: string }> = [
    ...COLLECTION_GROUP_SLUGS.map((group) => ({ id: group as MegaMenuId, label: dict.nav[group] })),
    { id: 'collections', label: dict.nav.collections },
  ];

  const browsableCategories = useMemo(() => getBrowsableCategories(categories), [categories]);

  const accountLabel = session ? `${dict.nav.account}: ${session.user.name}` : dict.nav.signIn;

  // ---- Mega menu panel ------------------------------------------------------
  const renderMegaPanel = () => {
    if (!openMega) return null;

    if (openMega === 'collections') {
      return (
        <div
          id="mega-panel"
          className="absolute inset-x-0 top-full hidden border-t border-ink/10 bg-ivory shadow-[0_34px_60px_-32px_rgba(28,25,23,0.45)] lg:block"
        >
          <div className="site-container grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_290px] lg:gap-12">
            <div className="grid grid-cols-3 gap-8">
              {COLLECTION_GROUP_SLUGS.map((group) => (
                <div key={group} className="min-w-0 space-y-3">
                  <button
                    type="button"
                    onClick={() => handleSelectNavCategory(group, null)}
                    className="group inline-flex items-center gap-2 font-display text-2xl font-medium leading-none text-ink transition-colors hover:text-wine cursor-pointer"
                  >
                    {dict.nav[group]}
                    <ArrowRight
                      className="h-4 w-4 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                  <ul className="space-y-2 border-t border-ink/10 pt-3">
                    {getCategoriesForGroup(categories, group).map((cat) => (
                      <li key={cat.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectNavCategory(group, cat.slug)}
                          className="text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                        >
                          {locale === 'bn' ? cat.nameBn : cat.nameEn}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="flex flex-col justify-between gap-5 border-l border-ink/10 pl-8">
              <div className="space-y-2">
                <p className="storefront-eyebrow text-wine">{dict.storefront.highlightsEyebrow}</p>
                <p className="text-[13px] leading-relaxed text-stone-600">
                  {dict.storefront.highlightsSubtitle}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleNavNewArrivals}
                  className="inline-flex items-center justify-between gap-2 bg-ink px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-wine cursor-pointer"
                >
                  {dict.nav.newArrivals}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleNavOffers}
                  className="inline-flex items-center justify-between gap-2 border border-ink/15 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink transition-colors hover:border-wine hover:text-wine cursor-pointer"
                >
                  {dict.nav.sale}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const group = openMega;
    const groupCategories = getCategoriesForGroup(categories, group);
    const promo = MEGA_PROMOS[group];

    return (
      <div
        id="mega-panel"
        className="absolute inset-x-0 top-full hidden border-t border-ink/10 bg-ivory shadow-[0_34px_60px_-32px_rgba(28,25,23,0.45)] lg:block"
      >
        <div className="site-container grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
          <div className="flex gap-10">
            <div className="w-44 shrink-0 space-y-3">
              <p className="storefront-eyebrow text-wine">{dict.storefront.filterCollection}</p>
              <button
                type="button"
                onClick={() => handleSelectNavCategory(group, null)}
                className="group inline-flex items-center gap-2 font-display text-3xl font-medium leading-none text-ink transition-colors hover:text-wine cursor-pointer"
              >
                {dict.nav[group]}
                <ArrowRight
                  className="h-4 w-4 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
                  aria-hidden="true"
                />
              </button>
              <p className="text-xs leading-relaxed text-stone-600">
                {dict.storefront[promo.bodyKey]}
              </p>
              <button
                type="button"
                onClick={() => handleSelectNavCategory(group, null)}
                className="inline-flex items-center gap-1.5 border-b border-wine/50 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-wine transition-colors hover:border-ink hover:text-ink cursor-pointer"
              >
                {dict.storefront.categoryShopCta}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <ul className="grid flex-1 grid-cols-2 content-start gap-x-8 gap-y-1 pt-0.5">
              {groupCategories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectNavCategory(group, cat.slug)}
                    className="group flex w-full items-center justify-between gap-2 py-1.5 text-left text-sm text-stone-700 transition-colors hover:text-wine cursor-pointer"
                  >
                    <span className="truncate">{locale === 'bn' ? cat.nameBn : cat.nameEn}</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={() => handleSelectNavCategory(group, null)}
            className="group relative hidden min-h-[220px] cursor-pointer overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ink lg:block"
          >
            <ProductImageFrame
              src={promo.imageUrl}
              alt={dict.storefront[promo.titleKey]}
              style={{ objectPosition: promo.imagePosition }}
              className="transition-transform duration-[1000ms] ease-out group-hover:scale-[1.04]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/25 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="storefront-eyebrow text-amber-200">{dict.storefront.filterCollection}</p>
              <p className="mt-1.5 font-display text-2xl font-medium leading-none text-white">
                {dict.storefront[promo.titleKey]}
              </p>
              <span className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ivory/90">
                {dict.storefront.categoryShopCta}
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-ivory text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:bg-ink focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-ivory"
      >
        Skip to main content
      </a>

      <header
        ref={headerRef}
        onMouseLeave={() => setOpenMega(null)}
        className="sticky top-0 z-40 print:hidden"
      >
        {/* Announcement / utility bar */}
        <div
          className={`overflow-hidden bg-ink text-ivory transition-[max-height,opacity] duration-300 ease-out ${
            condensed ? 'max-h-0 opacity-0' : 'max-h-16 opacity-100'
          }`}
        >
          <div className="site-container flex min-h-9 items-center justify-between gap-4 py-2 text-[10.5px] sm:text-[11px]">
            <p className="min-w-0 truncate text-ivory/85">{dict.nav.announcement}</p>
            <div className="flex shrink-0 items-center gap-4">
              <div className="hidden items-center gap-4 md:flex">
                <button
                  type="button"
                  onClick={() => navigateRoute('track')}
                  className="text-ivory/70 transition-colors hover:text-amber-200 cursor-pointer"
                >
                  {dict.nav.trackOrder}
                </button>
                <button
                  type="button"
                  onClick={() => openSupportPage('faq')}
                  className="text-ivory/70 transition-colors hover:text-amber-200 cursor-pointer"
                >
                  {dict.trust.navFaq}
                </button>
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => navigateRoute('backoffice')}
                    className="text-ivory/70 transition-colors hover:text-amber-200 cursor-pointer"
                  >
                    {dict.nav.backOffice}
                  </button>
                )}
                <span aria-hidden="true" className="h-3 w-px bg-ivory/20" />
                <button
                  type="button"
                  onClick={toggleLocale}
                  aria-label={dict.nav.language}
                  className="font-semibold tracking-[0.08em] text-amber-200/90 transition-colors hover:text-amber-100 cursor-pointer"
                >
                  {locale === 'en' ? dict.nav.switchToBn : dict.nav.switchToEn}
                </button>
              </div>
              <button
                type="button"
                onClick={handleNavNewArrivals}
                className="hidden items-center gap-1.5 font-semibold uppercase tracking-[0.14em] text-amber-200 transition-colors hover:text-amber-100 cursor-pointer md:inline-flex"
              >
                {dict.nav.announcementCta}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Main header bar */}
        <div
          className={`border-b border-ink/10 bg-ivory/95 backdrop-blur-md transition-shadow duration-300 ${
            condensed ? 'shadow-[0_16px_36px_-26px_rgba(28,25,23,0.6)]' : ''
          }`}
        >
          <div
            className={`site-container flex items-center justify-between gap-3 transition-[height] duration-300 sm:gap-4 lg:gap-6 ${
              condensed ? 'h-16' : 'h-[68px] lg:h-[76px]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(true);
                  setOpenMega(null);
                  setSearchOpen(false);
                }}
                aria-label={dict.nav.openMenu}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-drawer"
                className="-ml-1.5 flex h-10 w-10 shrink-0 items-center justify-center text-ink transition-colors hover:text-wine cursor-pointer lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={goHome}
                aria-label={dict.brand.name}
                className="group flex min-w-0 shrink-0 flex-col items-start text-left cursor-pointer"
              >
                <span className="font-display text-[26px] font-semibold leading-none tracking-[0.01em] text-ink transition-colors group-hover:text-wine sm:text-[30px]">
                  {dict.brand.name}
                </span>
                <span className="mt-1 hidden text-[8px] font-semibold uppercase tracking-[0.3em] text-stone-500 min-[400px]:block">
                  {dict.nav.logoSubtitle}
                </span>
              </button>
            </div>

            {/* Desktop primary nav */}
            <nav aria-label="Primary" className="hidden items-center gap-7 lg:flex">
              {megaNavItems.map((item) => {
                const expanded = openMega === item.id;
                return (
                  <div
                    key={item.id}
                    className="relative"
                    onMouseEnter={() => setOpenMega(item.id)}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenMega((prev) => (prev === item.id ? null : item.id))}
                      aria-expanded={expanded}
                      aria-haspopup="true"
                      aria-controls="mega-panel"
                      className={`inline-flex items-center gap-1 whitespace-nowrap py-2 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                        expanded ? 'text-wine' : 'text-ink hover:text-wine'
                      }`}
                    >
                      {item.label}
                      <ChevronDown
                        className={`h-3 w-3 transition-transform duration-200 ${
                          expanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={handleNavNewArrivals}
                className="whitespace-nowrap py-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-ink transition-colors hover:text-wine cursor-pointer"
              >
                {dict.nav.newArrivals}
              </button>
            </nav>

            {/* Actions */}
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={() => {
                  if (searchOpen) {
                    setSearchOpen(false);
                  } else {
                    openSearch();
                  }
                }}
                aria-label={dict.nav.search}
                aria-expanded={searchOpen}
                className={`flex h-10 w-10 items-center justify-center transition-colors cursor-pointer ${
                  searchOpen ? 'bg-sand text-wine' : 'text-ink hover:bg-sand hover:text-wine'
                }`}
              >
                <Search className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigateRoute('auth')}
                aria-label={accountLabel}
                title={session ? session.user.name : dict.nav.signIn}
                className="hidden h-10 w-10 items-center justify-center text-ink transition-colors hover:bg-sand hover:text-wine cursor-pointer sm:flex"
              >
                <User className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigateRoute('wishlist')}
                aria-label={`${dict.nav.wishlist} (${wishlistIds.length})`}
                className="relative hidden h-10 w-10 items-center justify-center text-ink transition-colors hover:bg-sand hover:text-wine cursor-pointer sm:flex"
              >
                <Heart className="h-[18px] w-[18px]" aria-hidden="true" />
                {wishlistIds.length > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-wine px-1 text-[9px] font-semibold leading-none text-white tabular-nums">
                    {formatCount(wishlistIds.length)}
                  </span>
                )}
              </button>

              <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-ink/15 sm:block" />

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={`${dict.nav.bag} (${totalUnits})`}
                className="flex h-10 items-center gap-2 px-1.5 text-ink transition-colors hover:text-wine cursor-pointer sm:px-2.5"
              >
                <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
                <span className="hidden text-[11px] font-semibold uppercase tracking-[0.14em] xl:inline">
                  {dict.nav.bag}
                </span>
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[10px] font-semibold leading-none text-ivory tabular-nums">
                  {formatCount(totalUnits)}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Desktop mega menu */}
        {renderMegaPanel()}

        {/* Header search panel */}
        {searchOpen && (
          <div className="absolute inset-x-0 top-full max-h-[calc(100vh-5rem)] overflow-y-auto border-t border-ink/10 bg-ivory shadow-[0_36px_64px_-32px_rgba(28,25,23,0.5)]">
            <div className="site-container py-6 sm:py-8">
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearchSubmit(searchQuery);
                }}
                className="flex items-center gap-3 border-b border-ink/20 pb-3"
              >
                <Search className="h-5 w-5 shrink-0 text-stone-500" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={dict.nav.searchPlaceholder}
                  aria-label={dict.nav.search}
                  className="min-w-0 flex-1 bg-transparent font-display text-2xl text-ink placeholder:text-stone-400 focus:outline-none sm:text-3xl"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label={dict.storefront.removeFilter}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-stone-500 transition-colors hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="submit"
                  className="hidden shrink-0 items-center gap-2 bg-ink px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-wine cursor-pointer sm:inline-flex"
                >
                  {dict.nav.searchButton}
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label={dict.nav.closeSearch}
                  className="flex h-9 w-9 shrink-0 items-center justify-center text-stone-600 transition-colors hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>

              <div className="mt-5 max-w-3xl">
                {!searchQuery.trim() ? (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                      {dict.nav.trending}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {TRENDING_SEARCH_TERMS.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setSearchQuery(term)}
                          className="border border-ink/15 px-3.5 py-1.5 text-xs text-ink transition-colors hover:border-ink hover:bg-ink hover:text-ivory cursor-pointer"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div aria-live="polite">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                        {searchFuzzy
                          ? `${dict.storefront.suggestionsFuzzyTitle} “${searchQuery.trim()}”`
                          : dict.storefront.suggestionsTitle}
                      </p>
                      {searchLoading && (
                        <span className="text-[11px] text-stone-400">{dict.storefront.loadingProducts}</span>
                      )}
                    </div>

                    {searchSuggestions.length > 0 && (
                      <ul className="mt-2 divide-y divide-ink/10 border-y border-ink/10">
                        {searchSuggestions.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSearchOpen(false);
                                setSearchQuery('');
                                openProduct(item.slug);
                              }}
                              className="flex w-full items-center gap-4 py-3 text-left transition-colors hover:bg-sand/60 cursor-pointer"
                            >
                              <span className="block h-16 w-12 shrink-0 overflow-hidden bg-stone-200">
                                <ProductImageFrame
                                  src={getCategoryPreviewImage(item.categoryId)}
                                  alt={locale === 'bn' ? item.nameBn : item.nameEn}
                                />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-ink">
                                  {locale === 'bn' ? item.nameBn : item.nameEn}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                                  {item.brand} · {item.fabric}
                                </span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold text-ink tabular-nums">
                                {formatPrice(item.discountPricePoisha ?? item.basePricePoisha)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {!searchLoading && searchSuggestions.length === 0 && (
                      <p className="mt-3 text-sm text-stone-500">
                        {dict.storefront.emptySearchTitle.replace('{query}', searchQuery.trim())}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSearchSubmit(searchQuery)}
                      className="mt-4 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-wine transition-colors hover:text-ink cursor-pointer"
                    >
                      {dict.nav.searchButton}: “{searchQuery.trim()}”
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={dict.nav.menuTitle}
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-ink/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[88%] max-w-sm flex-col bg-ivory shadow-2xl">
            <div className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
              <div className="flex flex-col">
                <span className="font-display text-[26px] font-semibold leading-none text-ink">
                  {dict.brand.name}
                </span>
                <span className="mt-1 text-[8px] font-semibold uppercase tracking-[0.3em] text-stone-500">
                  {dict.nav.logoSubtitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={dict.nav.closeMenu}
                className="flex h-10 w-10 items-center justify-center text-ink transition-colors hover:text-wine cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openSearch();
                }}
                className="flex w-full items-center gap-2.5 border border-ink/15 px-3.5 py-3 text-left text-sm text-stone-500 transition-colors hover:border-ink cursor-pointer"
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{dict.nav.searchPlaceholder}</span>
              </button>

              <nav aria-label="Mobile primary" className="mt-5">
                {COLLECTION_GROUP_SLUGS.map((group) => {
                  const cats = getCategoriesForGroup(categories, group);
                  const expanded = mobileGroupOpen === group;
                  return (
                    <div key={group} className="border-b border-ink/10">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectNavCategory(group, null)}
                          className="flex-1 py-3 text-left font-display text-2xl font-medium leading-none text-ink transition-colors hover:text-wine cursor-pointer"
                        >
                          {dict.nav[group]}
                        </button>
                        {cats.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMobileGroupOpen(expanded ? null : group)}
                            aria-expanded={expanded}
                            aria-label={`${dict.nav[group]} — ${dict.storefront.filterCategory}`}
                            className="flex h-10 w-10 items-center justify-center text-stone-600 transition-colors hover:text-wine cursor-pointer"
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform duration-200 ${
                                expanded ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                      {expanded && cats.length > 0 && (
                        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 pb-4">
                          {cats.map((cat) => (
                            <li key={cat.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectNavCategory(group, cat.slug)}
                                className="text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                              >
                                {locale === 'bn' ? cat.nameBn : cat.nameEn}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={handleNavNewArrivals}
                  className="flex w-full items-center justify-between gap-2 border-b border-ink/10 py-3 text-left font-display text-2xl font-medium leading-none text-ink transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.nav.newArrivals}
                  <ArrowRight className="h-4 w-4 text-stone-400" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleNavOffers}
                  className="flex w-full items-center justify-between gap-2 border-b border-ink/10 py-3 text-left font-display text-2xl font-medium leading-none text-wine cursor-pointer"
                >
                  {dict.nav.sale}
                  <ArrowRight className="h-4 w-4 text-wine/60" aria-hidden="true" />
                </button>
              </nav>

              <div className="mt-5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => navigateRoute('wishlist')}
                  className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.nav.wishlist}
                  {wishlistIds.length > 0 ? ` (${formatCount(wishlistIds.length)})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => navigateRoute('track')}
                  className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.nav.trackOrder}
                </button>
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => navigateRoute('backoffice')}
                    className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                  >
                    {dict.nav.backOffice}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openSupportPage('faq')}
                  className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.trust.navFaq}
                </button>
                <button
                  type="button"
                  onClick={() => openSupportPage('contact')}
                  className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.trust.navContact}
                </button>
                <button
                  type="button"
                  onClick={() => openSupportPage('returns')}
                  className="block w-full py-2 text-left text-[13px] text-stone-600 transition-colors hover:text-wine cursor-pointer"
                >
                  {dict.trust.navReturns}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ink/10 px-5 py-4">
              <button
                type="button"
                onClick={() => {
                  toggleLocale();
                  setMobileMenuOpen(false);
                }}
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-600 transition-colors hover:text-wine cursor-pointer"
              >
                {locale === 'en' ? 'বাংলায় দেখুন' : 'View in English'}
              </button>
              <button
                type="button"
                onClick={() => navigateRoute('auth')}
                className="inline-flex items-center gap-2 bg-ink px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ivory transition-colors hover:bg-wine cursor-pointer"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                {session ? session.user.name.split(' ')[0] : dict.nav.signIn}
              </button>
            </div>
          </aside>
        </div>
      )}

      <main
        id="main-content"
        className={`min-w-0 flex-1 ${
          route === 'shop' ? '' : 'site-container py-8 sm:py-10 lg:py-12 print:max-w-none print:p-0'
        }`}
      >
        <AppErrorBoundary
          title={dict.errorBoundary.title}
          body={dict.errorBoundary.body}
          reloadLabel={dict.errorBoundary.reload}
          homeLabel={dict.errorBoundary.backHome}
          onResetHome={() => navigateRoute('shop')}
        >
          <Suspense fallback={<RouteLoadingFallback />}>
            {route === 'shop' && (
              <CatalogView
                onSelectProduct={openProduct}
                onTrackOrder={() => navigateRoute('track')}
                onProceedToCheckout={() => navigateRoute('checkout')}
                selectedCategoryRequest={categoryRequest}
              />
            )}
            {route === 'product' && productSlug && (
              <ProductDetailView
                slug={productSlug}
                initialColor={variantColor}
                initialSize={variantSize}
                onSyncQuery={syncProductQuery}
                onBackToShop={() => navigateRoute('shop')}
                onSelectCategory={(topSlug, subSlug) => handleSelectNavCategory(topSlug, subSlug ?? null)}
                onSelectProduct={openProduct}
                onProceedToCheckout={() => navigateRoute('checkout')}
              />
            )}
            {route === 'wishlist' && (
              <WishlistView
                onSelectProduct={openProduct}
                onBackToShop={() => navigateRoute('shop')}
                onProceedToCheckout={() => navigateRoute('checkout')}
              />
            )}
            {route === 'checkout' && (
              <CheckoutView
                onBackToShop={() => navigateRoute('shop')}
                onTrackOrder={handleTrackOrder}
              />
            )}
            {route === 'track' && (
              <OrderTrackingView
                initialOrderNumber={trackTarget.orderNumber}
                initialPhone={trackTarget.phone}
              />
            )}
            {route === 'backoffice' && (
              <BackOfficeShell
                onNavigateAuth={() => navigateRoute('auth')}
                initialTab={backofficeTab ?? undefined}
              />
            )}
            {route === 'auth' && (
              <AuthView
                onSuccessNavigate={(target) => navigateRoute(target)}
                onTrackOrder={handleTrackOrder}
              />
            )}
            {route === 'support' && (
              <SupportPagesView
                activePage={supportPage}
                onSelectPage={openSupportPage}
                onTrackOrder={() => navigateRoute('track')}
              />
            )}
            {route === 'not-found' && (
              <NotFoundView
                onBackToShop={() => navigateRoute('shop')}
                onTrackOrder={() => navigateRoute('track')}
                onOpenFaq={() => openSupportPage('faq')}
              />
            )}
          </Suspense>
        </AppErrorBoundary>

        {[
          'shop',
          'product',
          'wishlist',
          'checkout',
          'track',
        ].includes(route) && <PromotionalPopup />}
      </main>

      <footer className="mt-auto border-t border-ink/10 bg-ink text-ivory print:hidden">
        <div className="site-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.25fr_0.85fr_0.75fr_0.85fr] lg:gap-12 lg:py-16">
          <div className="space-y-4">
            <p className="font-display text-3xl font-semibold leading-none tracking-[0.01em] text-ivory">
              {dict.brand.name}
            </p>
            <p className="max-w-sm text-[13px] leading-relaxed text-stone-300">
              {dict.brand.tagline}
            </p>
            <p className="text-xs text-stone-400">
              {locale === 'bn' ? SUPPORT_CHANNELS.hoursBn : SUPPORT_CHANNELS.hoursEn}
            </p>

                        <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                const email = newsletterEmail.trim();
                if (!isValidNewsletterEmail(email)) {
                  setNewsletterStatus('invalid');
                  return;
                }
                setNewsletterStatus('saving');
                try {
                  const result = await repositories.newsletter.subscribe(email);
                  if (result.alreadySubscribed) {
                    setNewsletterStatus('duplicate');
                  } else {
                    setNewsletterStatus('saved');
                    setNewsletterEmail('');
                  }
                } catch {
                  setNewsletterStatus('error');
                }
              }}
              noValidate
              className="max-w-sm space-y-2.5 pt-2"
            >
              <label
                htmlFor="footer-newsletter"
                className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-200"
              >
                {locale === 'bn' ? 'নতুন সংগ্রহের খবর' : 'Stay Updated'}
              </label>
              <div className="flex">
                <input
                  id="footer-newsletter"
                  type="email"
                  value={newsletterEmail}
                  disabled={newsletterStatus === 'saving'}
                  onChange={(e) => {
                    setNewsletterEmail(e.target.value);
                    if (newsletterStatus !== 'idle') setNewsletterStatus('idle');
                  }}
                  placeholder={locale === 'bn' ? 'আপনার ইমেইল' : 'you@example.com'}
                  className="min-w-0 flex-1 border border-ivory/20 bg-transparent px-3.5 py-2.5 text-xs text-ivory placeholder:text-stone-500 focus:border-amber-200 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={newsletterStatus === 'saving'}
                  className="shrink-0 cursor-pointer bg-amber-200 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink transition-colors hover:bg-amber-100 disabled:opacity-60"
                >
                  {newsletterStatus === 'saving'
                    ? locale === 'bn'
                      ? 'যাচ্ছে…'
                      : 'Joining…'
                    : locale === 'bn'
                      ? 'সাবস্ক্রাইব'
                      : 'Join'}
                </button>
              </div>
              {newsletterStatus === 'saved' && (
                <p role="status" className="text-[11px] text-amber-200">
                  {locale === 'bn'
                    ? 'সাবস্ক্রিপশন সফল হয়েছে! স্বাগতম ইমেইল পাঠানো হয়েছে।'
                    : "You're subscribed! Check your inbox for a welcome email."}
                </p>
              )}
              {newsletterStatus === 'duplicate' && (
                <p role="status" className="text-[11px] text-stone-400">
                  {locale === 'bn'
                    ? 'এই ইমেইলটি আগেই সাবস্ক্রাইব করা আছে।'
                    : 'This email is already subscribed.'}
                </p>
              )}
              {newsletterStatus === 'invalid' && (
                <p role="alert" className="text-[11px] text-rose-300">
                  {locale === 'bn'
                    ? 'সঠিক ইমেইল ঠিকানা লিখুন।'
                    : 'Please enter a valid email address.'}
                </p>
              )}
              {newsletterStatus === 'error' && (
                <p role="alert" className="text-[11px] text-rose-300">
                  {locale === 'bn'
                    ? 'এখন সাবস্ক্রাইব করা যায়নি। আবার চেষ্টা করুন।'
                    : 'Could not subscribe right now. Please try again.'}
                </p>
              )}
            </form>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
              {dict.trust.footerShop}
            </p>
            <ul className="space-y-2 text-[13px] text-stone-300">
              <li>
                <button
                  type="button"
                  onClick={() => handleSelectNavCategory('all', null)}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.nav.shopAll}
                </button>
              </li>
              {COLLECTION_GROUP_SLUGS.map((group) => (
                <li key={group}>
                  <button
                    type="button"
                    onClick={() => handleSelectNavCategory(group, null)}
                    className="transition-colors hover:text-ivory cursor-pointer"
                  >
                    {dict.nav[group]}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={handleNavNewArrivals}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.nav.newArrivals}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={handleNavOffers}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.nav.sale}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateRoute('wishlist')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.nav.wishlist}
                </button>
              </li>
            </ul>

            {browsableCategories.length > 0 && (
              <div className="space-y-2 border-t border-ivory/10 pt-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                  {dict.nav.categories}
                </p>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-stone-400">
                  {browsableCategories.map((cat) => (
                    <li key={cat.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectNavCategory(cat.slug, null)}
                        className="text-left transition-colors hover:text-ivory cursor-pointer"
                      >
                        {locale === 'bn' ? cat.nameBn : cat.nameEn}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
              {dict.trust.footerCare}
            </p>
            <ul className="space-y-2 text-[13px] text-stone-300">
              <li>
                <button
                  type="button"
                  onClick={() => navigateRoute('track')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.nav.trackOrder}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('faq')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navFaq}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('shipping')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navShipping}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('returns')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navReturns}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('contact')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navContact}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
              {dict.trust.footerLegal}
            </p>
            <ul className="space-y-2 text-[13px] text-stone-300">
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('privacy')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navPrivacy}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('terms')}
                  className="transition-colors hover:text-ivory cursor-pointer"
                >
                  {dict.trust.navTerms}
                </button>
              </li>
              <li>
                <a
                  href={`tel:${SUPPORT_CHANNELS.whatsappDigits}`}
                  className="font-mono text-xs transition-colors hover:text-ivory"
                >
                  {SUPPORT_CHANNELS.whatsappDisplay}
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={toggleLocale}
                  className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-amber-200 cursor-pointer"
                >
                  {locale === 'en' ? 'বাংলায় দেখুন (BN)' : 'View in English (EN)'}
                </button>
              </li>
            </ul>
            <p className="border-t border-ivory/10 pt-3 text-[11px] leading-relaxed text-stone-400">
              {dict.trust.paymentsAccepted}
            </p>
          </div>
        </div>

        <div className="border-t border-ivory/10">
          <div className="site-container flex flex-col gap-1.5 py-5 text-[11px] text-stone-400 sm:flex-row sm:items-center sm:justify-between">
            <span>
              © {new Date().getFullYear()} {dict.brand.name} · Dhaka &amp; Chattogram
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-stone-500">
              {dict.brand.tagline}
            </span>
          </div>
        </div>
      </footer>

      {route !== 'backoffice' && (
        <FloatingSupportWidget
          liftForMobileBar={route === 'product'}
          onOpenSupportPage={openSupportPage}
          onTrackOrder={() => navigateRoute('track')}
        />
      )}

      <CartDrawer onProceedToCheckout={() => navigateRoute('checkout')} />

      {lastRemoved && (
        <div
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-4 bg-ink px-4 py-3 text-xs text-ivory shadow-xl print:hidden sm:w-auto"
        >
          <span className="min-w-0">{dict.cart.removedToast.replace('{name}', lastRemoved.productName)}</span>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={undoRemove}
              className="font-semibold text-amber-200 underline transition-colors hover:text-amber-100 cursor-pointer"
            >
              {dict.actions.undo}
            </button>
            <button
              type="button"
              onClick={dismissUndo}
              aria-label="Dismiss notification"
              className="text-stone-400 transition-colors hover:text-ivory cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <AuthProvider>
          <WishlistProvider>
            <CartProvider>
              <AppShell />
            </CartProvider>
          </WishlistProvider>
        </AuthProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
