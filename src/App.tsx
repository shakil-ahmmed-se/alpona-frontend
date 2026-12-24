/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Menu, ShoppingBag, X } from 'lucide-react';
import { AuthProvider, useAuth } from './app/authContext';
import { I18nProvider, useI18n } from './app/i18n';
import {
  parseLocationToRoute,
  type ResolvedAppRoute,
  type SupportPageSlug,
} from './features/auth-rbac/authHelpers';
import { CartProvider, useCart } from './features/cart/CartContext';
import { CartDrawer } from './features/cart/CartDrawer';
import { CatalogView, type CategorySelectRequest } from './features/catalog/CatalogView';
import { ProductDetailView } from './features/catalog/ProductDetailView';
import { saveNewsletterEmail } from './features/catalog/seoAndGrowthHelpers';
import { WishlistProvider, useWishlist } from './features/catalog/WishlistContext';
import { FloatingSupportWidget } from './features/trust/FloatingSupportWidget';
import { SUPPORT_CHANNELS } from './features/trust/trustContent';
import { repositories } from './services/repositories';
import { useEscapeKey } from './shared/hooks/useEscapeKey';
import { Role, type Category } from './shared/types/domain';
import { AppErrorBoundary } from './shared/ui/AppErrorBoundary';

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

function AppShell() {
  const initialLocation = useMemo(() => readInitialLocation(), []);
  const [route, setRoute] = useState<ResolvedAppRoute>(initialLocation.route);
  const [productSlug, setProductSlug] = useState<string | null>(initialLocation.productSlug);
  const [variantColor, setVariantColor] = useState<string | null>(initialLocation.color);
  const [variantSize, setVariantSize] = useState<string | null>(initialLocation.size);
  const [supportPage, setSupportPage] = useState<SupportPageSlug>(
    initialLocation.supportPage ?? 'contact',
  );
  const [trackTarget, setTrackTarget] = useState<{
    orderNumber: string | null;
    phone: string | null;
  }>({ orderNumber: null, phone: null });
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryRequest, setCategoryRequest] = useState<CategorySelectRequest | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<'idle' | 'saved' | 'duplicate' | 'invalid'>('idle');
  const categoryMenuRef = useRef<HTMLDivElement>(null);

  const { session } = useAuth();
  const { locale, dict, toggleLocale, formatCount } = useI18n();
  const { totalUnits, setDrawerOpen, lastRemoved, undoRemove, dismissUndo } = useCart();
  const { wishlistIds } = useWishlist();

  const isStaff = Boolean(session && session.user.role !== Role.Customer);

  useEscapeKey(categoryMenuOpen || mobileMenuOpen, () => {
    setCategoryMenuOpen(false);
    setMobileMenuOpen(false);
  });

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

  useEffect(() => {
    if (!categoryMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [categoryMenuOpen]);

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

  const topCategories = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories],
  );

  const subCategoriesByParent = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const c of categories) {
      if (!c.parentId) continue;
      const list = map.get(c.parentId) ?? [];
      list.push(c);
      map.set(c.parentId, list);
    }
    return map;
  }, [categories]);

  const clearProductUrlParams = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.pathname = '/';
    url.searchParams.delete('product');
    url.searchParams.delete('color');
    url.searchParams.delete('size');
    url.searchParams.delete('page');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const navigateRoute = useCallback(
    (next: Exclude<ResolvedAppRoute, 'product' | 'support' | 'not-found'>) => {
      clearProductUrlParams();
      setProductSlug(null);
      setVariantColor(null);
      setVariantSize(null);
      setCategoryMenuOpen(false);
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearProductUrlParams],
  );

  const openSupportPage = useCallback((page: SupportPageSlug) => {
    setSupportPage(page);
    setProductSlug(null);
    setVariantColor(null);
    setVariantSize(null);
    setCategoryMenuOpen(false);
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
      clearProductUrlParams();
      setProductSlug(null);
      setVariantColor(null);
      setVariantSize(null);
      setCategoryMenuOpen(false);
      setMobileMenuOpen(false);
      setRoute('shop');
      setCategoryRequest({
        topSlug,
        subSlug,
        nonce: Date.now(),
      });
    },
    [clearProductUrlParams],
  );

  const openProduct = useCallback((slug: string) => {
    if (!slug) return;
    setProductSlug(slug);
    setVariantColor(null);
    setVariantSize(null);
    setCategoryMenuOpen(false);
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

  const primaryNavLinks: ReadonlyArray<{
    id: 'wishlist' | 'track' | 'backoffice';
    label: string;
  }> = [
    {
      id: 'wishlist',
      label:
        wishlistIds.length > 0
          ? `${dict.nav.wishlist} (${formatCount(wishlistIds.length)})`
          : dict.nav.wishlist,
    },
    { id: 'track', label: dict.nav.trackOrder },
    ...(isStaff ? [{ id: 'backoffice' as const, label: dict.nav.backOffice }] : []),
  ];

  const primaryActionLabel = session ? session.user.name.split(' ')[0] : dict.nav.signIn;

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:bg-teal-700 focus:text-white focus:rounded-lg"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 md:gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={dict.nav.openMenu}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="md:hidden p-2 -ml-2 text-stone-700 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                navigateRoute('shop');
              }}
              className="text-xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
            >
              {dict.brand.name}
            </a>
          </div>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigateRoute('shop')}
              aria-current={route === 'shop' || route === 'product' || route === 'checkout' ? 'page' : undefined}
              className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                route === 'shop' || route === 'product' || route === 'checkout'
                  ? 'text-teal-700 border-teal-700'
                  : 'text-stone-600 border-transparent hover:text-stone-900'
              }`}
            >
              {dict.nav.shop}
            </button>

            <div ref={categoryMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCategoryMenuOpen((open) => !open)}
                aria-expanded={categoryMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1 py-1 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 border-transparent"
              >
                <span>{dict.nav.categories}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    categoryMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {categoryMenuOpen && (
                <div
                  role="menu"
                  aria-label={dict.nav.categories}
                  className="absolute left-0 top-full mt-2 w-[480px] bg-white border border-stone-200 rounded-xl shadow-lg p-5 z-40"
                >
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3 mb-4">
                    <span className="text-xs font-semibold text-stone-900">
                      {dict.storefront.categoriesTitle}
                    </span>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectNavCategory('all', null)}
                      className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                    >
                      {dict.nav.allCategories}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-5">
                    {topCategories.map((parent) => {
                      const children = subCategoriesByParent.get(parent.id) ?? [];
                      return (
                        <div key={parent.id} className="space-y-2">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleSelectNavCategory(parent.slug, null)}
                            className="text-xs font-semibold text-stone-900 hover:text-teal-700 transition-colors cursor-pointer block text-left"
                          >
                            {locale === 'bn' ? parent.nameBn : parent.nameEn}
                          </button>
                          <ul className="space-y-1.5">
                            {children.length > 0 ? (
                              children.map((child) => (
                                <li key={child.id}>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => handleSelectNavCategory(parent.slug, child.slug)}
                                    className="text-xs text-stone-600 hover:text-teal-700 transition-colors cursor-pointer block text-left"
                                  >
                                    {locale === 'bn' ? child.nameBn : child.nameEn}
                                  </button>
                                </li>
                              ))
                            ) : (
                              <li>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => handleSelectNavCategory(parent.slug, null)}
                                  className="text-xs text-stone-600 hover:text-teal-700 transition-colors cursor-pointer block text-left"
                                >
                                  {dict.storefront.viewAll}
                                </button>
                              </li>
                            )}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {primaryNavLinks.map((item) => {
              const isActive = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateRoute(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-teal-700 border-teal-700'
                      : 'text-stone-600 border-transparent hover:text-stone-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`${dict.nav.bag} (${totalUnits})`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-teal-700" />
              <span>
                {dict.nav.bag} ({formatCount(totalUnits)})
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateRoute('auth')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryActionLabel}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={dict.nav.menuTitle}
          className="fixed inset-0 z-50 md:hidden flex"
        >
          <div
            className="fixed inset-0 bg-stone-950/50 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[82%] max-w-xs bg-white h-full shadow-xl flex flex-col">
            <div className="h-16 px-4 border-b border-stone-200 flex items-center justify-between">
              <span className="text-lg font-bold tracking-tight text-stone-900">
                {dict.brand.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={dict.nav.closeMenu}
                className="p-2 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
              <nav aria-label="Mobile primary" className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigateRoute('shop')}
                  className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                    route === 'shop' ? 'bg-teal-50 text-teal-800' : 'text-stone-800 hover:bg-stone-50'
                  }`}
                >
                  {dict.nav.shop}
                </button>
                {primaryNavLinks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateRoute(item.id)}
                    className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      route === item.id
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-stone-800 hover:bg-stone-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              {topCategories.length > 0 && (
                <div className="border-t border-stone-200 pt-5 space-y-4">
                  <div className="flex items-center justify-between px-3">
                    <span className="text-xs font-semibold text-stone-500">
                      {dict.nav.categories}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectNavCategory('all', null)}
                      className="text-xs font-medium text-teal-700 cursor-pointer"
                    >
                      {dict.nav.allCategories}
                    </button>
                  </div>
                  <div className="space-y-4 px-3">
                    {topCategories.map((parent) => {
                      const children = subCategoriesByParent.get(parent.id) ?? [];
                      return (
                        <div key={parent.id} className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => handleSelectNavCategory(parent.slug, null)}
                            className="text-sm font-semibold text-stone-900 hover:text-teal-700 cursor-pointer block text-left"
                          >
                            {locale === 'bn' ? parent.nameBn : parent.nameEn}
                          </button>
                          {children.length > 0 && (
                            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                              {children.map((child) => (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => handleSelectNavCategory(parent.slug, child.slug)}
                                  className="text-xs text-stone-600 hover:text-teal-700 cursor-pointer"
                                >
                                  {locale === 'bn' ? child.nameBn : child.nameEn}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="border-t border-stone-200 pt-4 px-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-stone-600">
                <button
                  type="button"
                  onClick={() => openSupportPage('faq')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navFaq}
                </button>
                <button
                  type="button"
                  onClick={() => openSupportPage('contact')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navContact}
                </button>
                <button
                  type="button"
                  onClick={() => openSupportPage('returns')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navReturns}
                </button>
              </div>
            </div>

            <div className="border-t border-stone-200 px-4 py-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  toggleLocale();
                  setMobileMenuOpen(false);
                }}
                className="text-xs font-medium text-stone-700 hover:text-teal-700 cursor-pointer"
              >
                {locale === 'en' ? 'বাংলায় দেখুন (BN)' : 'View in English (EN)'}
              </button>
              <button
                type="button"
                onClick={() => navigateRoute('auth')}
                className="px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {primaryActionLabel}
              </button>
            </div>
          </aside>
        </div>
      )}

      <main id="main-content" className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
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
              <BackOfficeShell onNavigateAuth={() => navigateRoute('auth')} />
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
      </main>

      <footer className="border-t border-stone-200 bg-white print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="space-y-3">
            <p className="text-base font-bold tracking-tight text-stone-900">{dict.brand.name}</p>
            <p className="text-stone-600 leading-relaxed">{dict.brand.tagline}</p>
            <p className="text-stone-500">
              {locale === 'bn' ? SUPPORT_CHANNELS.hoursBn : SUPPORT_CHANNELS.hoursEn}
            </p>
            <button
              type="button"
              onClick={toggleLocale}
              className="font-medium text-teal-700 hover:text-teal-800 transition-colors cursor-pointer"
            >
              {locale === 'en' ? 'বাংলায় দেখুন (BN)' : 'View in English (EN)'}
            </button>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                const status = saveNewsletterEmail(newsletterEmail);
                setNewsletterStatus(status);
                if (status === 'saved') {
                  setNewsletterEmail('');
                }
              }}
              noValidate
              className="pt-2 space-y-2 border-t border-stone-100"
            >
              <label htmlFor="footer-newsletter" className="block font-semibold text-stone-900">
                {locale === 'bn' ? 'নতুন সংগ্রহের খবর' : 'Stay Updated'}
              </label>
              <div className="flex gap-2">
                <input
                  id="footer-newsletter"
                  type="email"
                  value={newsletterEmail}
                  onChange={(e) => {
                    setNewsletterEmail(e.target.value);
                    if (newsletterStatus !== 'idle') setNewsletterStatus('idle');
                  }}
                  placeholder={locale === 'bn' ? 'আপনার ইমেইল' : 'you@example.com'}
                  className="min-w-0 flex-1 px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {locale === 'bn' ? 'সাবস্ক্রাইব' : 'Join'}
                </button>
              </div>
              {newsletterStatus === 'saved' && (
                <p role="status" className="text-[11px] text-teal-700">
                  {locale === 'bn'
                    ? 'সংরক্ষিত হয়েছে (ফ্রন্টএন্ড প্রিভিউ)।'
                    : 'Saved locally (frontend preview).'}
                </p>
              )}
              {newsletterStatus === 'duplicate' && (
                <p role="status" className="text-[11px] text-stone-600">
                  {locale === 'bn'
                    ? 'এই ইমেইলটি আগেই যুক্ত আছে।'
                    : 'This email is already on your preview list.'}
                </p>
              )}
              {newsletterStatus === 'invalid' && (
                <p role="alert" className="text-[11px] text-rose-700">
                  {locale === 'bn'
                    ? 'সঠিক ইমেইল ঠিকানা লিখুন।'
                    : 'Please enter a valid email address.'}
                </p>
              )}
            </form>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-stone-900">{dict.trust.footerShop}</p>
            <ul className="space-y-2 text-stone-600">
              <li>
                <button
                  type="button"
                  onClick={() => handleSelectNavCategory('all', null)}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.nav.allCategories}
                </button>
              </li>
              {topCategories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectNavCategory(cat.slug, null)}
                    className="hover:text-teal-700 cursor-pointer"
                  >
                    {locale === 'bn' ? cat.nameBn : cat.nameEn}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => navigateRoute('wishlist')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.nav.wishlist}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-stone-900">{dict.trust.footerCare}</p>
            <ul className="space-y-2 text-stone-600">
              <li>
                <button
                  type="button"
                  onClick={() => navigateRoute('track')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.nav.trackOrder}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('faq')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navFaq}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('shipping')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navShipping}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('returns')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navReturns}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('contact')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navContact}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-stone-900">{dict.trust.footerLegal}</p>
            <ul className="space-y-2 text-stone-600">
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('privacy')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navPrivacy}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openSupportPage('terms')}
                  className="hover:text-teal-700 cursor-pointer"
                >
                  {dict.trust.navTerms}
                </button>
              </li>
              <li>
                <a
                  href={`tel:${SUPPORT_CHANNELS.whatsappDigits}`}
                  className="font-mono hover:text-teal-700"
                >
                  {SUPPORT_CHANNELS.whatsappDisplay}
                </a>
              </li>
            </ul>
            <p className="pt-2 text-[11px] text-stone-500 border-t border-stone-100">
              {dict.trust.paymentsAccepted}
            </p>
          </div>
        </div>
        <div className="border-t border-stone-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
            <span>© {new Date().getFullYear()} {dict.brand.name} · Dhaka &amp; Chattogram</span>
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
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] sm:w-auto max-w-md bg-stone-900 text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center justify-between gap-4 text-xs print:hidden"
        >
          <span className="min-w-0">{dict.cart.removedToast.replace('{name}', lastRemoved.productName)}</span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={undoRemove}
              className="font-semibold text-teal-300 hover:text-teal-200 underline cursor-pointer"
            >
              {dict.actions.undo}
            </button>
            <button
              type="button"
              onClick={dismissUndo}
              aria-label="Dismiss notification"
              className="text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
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
      <AuthProvider>
        <WishlistProvider>
          <CartProvider>
            <AppShell />
          </CartProvider>
        </WishlistProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
