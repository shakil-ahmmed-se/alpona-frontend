/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Layers,
  Megaphone,
  MessageSquare,
  Package,
  RotateCcw,
  ScrollText,
  Settings,
  ShoppingBag,
  Tag,
  Users,
} from 'lucide-react';
import { useAuth, useCan } from './authContext';
import { useI18n } from './i18n';
import type { Permission } from '../features/auth-rbac/permissions';
import { BackOfficeCampaignsView } from '../features/backoffice/BackOfficeCampaignsView';
import { BackOfficeAuditView } from '../features/backoffice/BackOfficeAuditView';
import { BackOfficeCatalogView } from '../features/backoffice/BackOfficeCatalogView';
import { BackOfficeCmsView } from '../features/backoffice/BackOfficeCmsView';
import { BackOfficeCustomersView } from '../features/backoffice/BackOfficeCustomersView';
import { BackOfficeInventoryView } from '../features/backoffice/BackOfficeInventoryView';
import { BackOfficeMarketingView } from '../features/backoffice/BackOfficeMarketingView';
import { BackOfficeMessagesView } from '../features/backoffice/BackOfficeMessagesView';
import { BackOfficeSocialInbox } from '../features/backoffice/BackOfficeSocialInbox';
import { BackOfficeOrdersView } from '../features/backoffice/BackOfficeOrdersView';
import { BackOfficeOverview } from '../features/backoffice/BackOfficeOverview';
import { BackOfficeReportsView } from '../features/backoffice/BackOfficeReportsView';
import { BackOfficeReturnsView } from '../features/backoffice/BackOfficeReturnsView';
import { BackOfficePaymentsView } from '../features/backoffice/BackOfficePaymentsView';
import { BackOfficeSettingsView } from '../features/backoffice/BackOfficeSettingsView';
import { BackOfficeTransfersView } from '../features/backoffice/BackOfficeTransfersView';
import { formatOutletNames } from '../features/backoffice/backofficePagination';
import { SocialPosOrderModal, type SocialOrderPrefill } from '../features/backoffice/SocialPosOrderModal';
import { OrderInvoiceModal } from '../features/checkout/OrderInvoiceModal';
import { repositories } from '../services/repositories';
import { subscribeRealtimeEvents } from '../services/realtime/eventStream';
import type { OrderTrackingBundle, PlatformSettings } from '../services/repositories/interfaces';
import { ErrorBanner, Forbidden403View } from '../shared/ui/Primitives';
import {
  OrderChannel,
  Role,
  type AuditLog,
  type Category,
  type Customer,
  type DeliveryZone,
  type InventoryItem,
  type Order,
  type Outlet,
  type Product,
  type Shipment,
  type StockMovement,
  type StockTransfer,
  type User,
  type Variant,
} from '../shared/types/domain';

type BackOfficeTab =
  | 'overview'
  | 'orders'
  | 'returns'
  | 'catalog'
  | 'inventory'
  | 'transfers'
  | 'customers'
  | 'marketing'
  | 'campaigns'
  | 'cms'
  | 'messages'
  | 'social'
  | 'reports'
  | 'payments'
  | 'audit'
  | 'settings';

interface BackOfficeShellProps {
  onNavigateAuth: () => void;
  initialTab?: string;
}

const VALID_TABS: BackOfficeTab[] = [
  'overview', 'orders', 'returns', 'catalog', 'inventory', 'transfers', 'customers',
  'marketing', 'campaigns', 'cms', 'messages', 'social', 'reports', 'payments', 'audit', 'settings',
];

interface NavItem {
  id: BackOfficeTab;
  label: string;
  allowed: boolean;
  permission: Permission;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  key: 'workspace' | 'sales' | 'catalog' | 'insights' | 'admin';
  label: string | null;
  ids: BackOfficeTab[];
}

export function BackOfficeShell({ onNavigateAuth, initialTab }: BackOfficeShellProps) {
  const { session, activeOutletId, setActiveOutletId, handleApiError, loading: authLoading } = useAuth();
  const { locale, dict, formatCount } = useI18n();

  const initialTabValid = initialTab && VALID_TABS.includes(initialTab as BackOfficeTab)
    ? (initialTab as BackOfficeTab)
    : 'overview';

  const [tab, setTab] = useState<BackOfficeTab>(initialTabValid);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [staffUsers, setStaffUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    vatRatePercent: 7.5,
    maxQtyPerVariantPerOrder: 5,
    codFailBlockThreshold: 2,
    reservationTtlMinutes: 15,
    mockLatencyMsMin: 200,
    mockLatencyMsMax: 450,
    failureInjectionRate: 0,
  });

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [posModalOpen, setPosModalOpen] = useState(false);
  const [posPrefill, setPosPrefill] = useState<SocialOrderPrefill | null>(null);
  const [createdInvoiceBundle, setCreatedInvoiceBundle] = useState<OrderTrackingBundle | null>(null);
  const [socialAwaiting, setSocialAwaiting] = useState(0);
  const [socialRefreshSignal, setSocialRefreshSignal] = useState(0);
  const socialBadgeTimer = useRef<number | null>(null);

  const canOrders = useCan('order:read:outlet');
  const canCatalogManage = useCan('catalog:update');
  const canCampaigns = useCan('coupons:write');
  const canInventory = useCan('inventory:read:outlet');
  const canTransfers = useCan('inventory:transfer:request');
  const canCustomers = useCan('customer:read');
  const canMessages = useCan('contact:read');
  const canOutletReports = useCan('report:view:outlet');
  const canGlobalReports = useCan('report:view:global');
  const canAudit = useCan('audit:read');
  const canSettings = useCan('settings:payments:manage');
  const canUsersManage = useCan('settings:users:manage');
  const socialInboxT = dict.backoffice.socialInbox as unknown as Record<string, string>;

  const navItems: NavItem[] = [
    { id: 'overview', label: dict.backoffice.overview, allowed: true, permission: 'report:view:sales_own', icon: LayoutDashboard },
    { id: 'orders', label: dict.backoffice.orders, allowed: canOrders, permission: 'order:read:outlet', icon: ClipboardList },
    { id: 'returns', label: locale === 'bn' ? 'রিটার্ন ও এক্সচেঞ্জ' : 'Returns & Exchanges', allowed: canOrders, permission: 'order:read:outlet', icon: RotateCcw },
    { id: 'catalog', label: dict.backoffice.catalog, allowed: canCatalogManage, permission: 'catalog:update', icon: ShoppingBag },
    { id: 'inventory', label: dict.backoffice.inventory, allowed: canInventory, permission: 'inventory:read:outlet', icon: Package },
    { id: 'transfers', label: dict.backoffice.transfers, allowed: canTransfers, permission: 'inventory:transfer:request', icon: ArrowLeftRight },
    { id: 'customers', label: dict.backoffice.customers, allowed: canCustomers, permission: 'customer:read', icon: Users },
    { id: 'marketing', label: locale === 'bn' ? 'কুপন ও রিভিউ' : 'Coupons & Reviews', allowed: canCatalogManage || canSettings, permission: 'catalog:update', icon: Tag },
    { id: 'campaigns', label: locale === 'bn' ? 'প্রচার অভিযান' : 'Promotional Campaigns', allowed: canCampaigns, permission: 'coupons:write', icon: Megaphone },
    { id: 'cms', label: locale === 'bn' ? 'সিএমএস ও ব্যানার' : 'CMS & Banners', allowed: canCatalogManage, permission: 'catalog:update', icon: Layers },
    { id: 'messages', label: dict.backoffice.messages, allowed: canMessages, permission: 'contact:read', icon: MessageSquare },
    { id: 'social', label: dict.backoffice.social, allowed: canMessages, permission: 'contact:read', icon: MessageSquare },
    { id: 'reports', label: dict.backoffice.reports, allowed: canOutletReports || canGlobalReports, permission: 'report:view:outlet', icon: BarChart3 },
    { id: 'payments', label: 'Payments', allowed: canSettings, permission: 'settings:payments:manage', icon: CreditCard },
    { id: 'audit', label: dict.backoffice.audit, allowed: canAudit, permission: 'audit:read', icon: ScrollText },
    { id: 'settings', label: dict.backoffice.settings, allowed: canSettings, permission: 'settings:payments:manage', icon: Settings },
  ];

  const navGroups: NavGroup[] = [
    { key: 'workspace', label: null, ids: ['overview'] },
    { key: 'sales', label: dict.backoffice.navGroups.sales, ids: ['orders', 'returns', 'customers', 'messages', 'social'] },
    { key: 'catalog', label: dict.backoffice.navGroups.catalog, ids: ['catalog', 'cms', 'inventory', 'transfers'] },
    { key: 'insights', label: dict.backoffice.navGroups.insights, ids: ['marketing', 'campaigns', 'reports', 'payments'] },
    { key: 'admin', label: dict.backoffice.navGroups.admin, ids: ['audit', 'settings'] },
  ];

  /* Live "needs reply" count shown on the Social Inbox navigation item */
  const loadSocialAwaiting = useCallback(async () => {
    if (!session || session.user.role === Role.Customer || !canMessages) {
      setSocialAwaiting(0);
      return;
    }
    try {
      const res = await repositories.socialInbox.listConversations(session, {
        awaitingReply: true,
      });
      setSocialAwaiting(res.summary.awaitingReply);
    } catch {
      // Non-blocking: keep the last known count if the inbox is temporarily unavailable.
    }
  }, [session, canMessages]);

  useEffect(() => {
    void loadSocialAwaiting();
  }, [loadSocialAwaiting, tab]);

  useEffect(() => {
    if (!session || session.user.role === Role.Customer || !canMessages) return;
    const unsubscribe = subscribeRealtimeEvents((evt) => {
      if (evt.type !== 'social:updated') return;
      if (socialBadgeTimer.current) window.clearTimeout(socialBadgeTimer.current);
      socialBadgeTimer.current = window.setTimeout(() => {
        void loadSocialAwaiting();
      }, 500);
    });
    return () => {
      unsubscribe();
      if (socialBadgeTimer.current) window.clearTimeout(socialBadgeTimer.current);
    };
  }, [session, canMessages, loadSocialAwaiting]);

  const loadScopedData = useCallback(async () => {
    if (!session || session.user.role === Role.Customer) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      // Load each slice independently so one failing endpoint does not wipe
      // the whole back-office, while still surfacing the real API error.
      const slices = [
        { label: 'outlets', promise: repositories.settings.listOutlets() },
        {
          label: 'orders',
          promise: canOrders
            ? repositories.orders.list(session, { outletId: activeOutletId })
            : Promise.resolve([]),
        },
        {
          label: 'shipments',
          promise: canOrders
            ? repositories.orders.listShipments(session, activeOutletId)
            : Promise.resolve([]),
        },
        {
          label: 'inventory',
          promise: canInventory
            ? repositories.inventory.listByOutlet(session, activeOutletId)
            : Promise.resolve([]),
        },
        {
          label: 'stock movements',
          promise: canInventory
            ? repositories.inventory.listMovements(session, activeOutletId)
            : Promise.resolve([]),
        },
        {
          label: 'transfers',
          promise: canTransfers
            ? repositories.inventory.listTransfers(session, activeOutletId)
            : Promise.resolve([] as StockTransfer[]),
        },
        { label: 'catalog', promise: repositories.products.listCatalogIndex() },
        { label: 'categories', promise: repositories.products.listCategories() },
        { label: 'delivery zones', promise: repositories.settings.listDeliveryZones() },
        { label: 'platform settings', promise: repositories.settings.getPlatformSettings() },
        {
          label: 'customers',
          promise: canCustomers
            ? repositories.customers.list(session)
            : Promise.resolve([] as Customer[]),
        },
        {
          label: 'staff',
          promise: canUsersManage
            ? repositories.settings.listStaff(session)
            : Promise.resolve([] as User[]),
        },
        {
          label: 'audit logs',
          promise: canAudit
            ? repositories.settings.listAuditLogs(session)
            : Promise.resolve([] as AuditLog[]),
        },
      ] as const;

      const settled = await Promise.allSettled(slices.map((s) => s.promise));
      const failures: string[] = [];
      const values = settled.map((result, idx) => {
        if (result.status === 'fulfilled') return result.value;
        failures.push(`${slices[idx].label}: ${handleApiError(result.reason)}`);
        return undefined;
      });

      const [
        outletRows,
        orderRows,
        shipmentRows,
        invRows,
        movRows,
        trfRows,
        catalogIndex,
        catRows,
        zoneRows,
        platSettings,
        customerRows,
        staffRows,
        auditRows,
      ] = values as [
        Outlet[] | undefined,
        Order[] | undefined,
        Shipment[] | undefined,
        InventoryItem[] | undefined,
        StockMovement[] | undefined,
        StockTransfer[] | undefined,
        { products: Product[]; variants: Variant[] } | undefined,
        Category[] | undefined,
        DeliveryZone[] | undefined,
        PlatformSettings | undefined,
        Customer[] | undefined,
        User[] | undefined,
        AuditLog[] | undefined,
      ];

      if (outletRows) setOutlets(outletRows);
      if (orderRows) setOrders(orderRows);
      if (shipmentRows) setShipments(shipmentRows);
      if (invRows) setInventory(invRows);
      if (movRows) setMovements(movRows);
      if (trfRows) setTransfers(trfRows);
      if (catalogIndex) {
        setProducts(catalogIndex.products);
        setVariants(catalogIndex.variants);
      }
      if (catRows) setCategories(catRows);
      if (zoneRows) setDeliveryZones(zoneRows);
      if (platSettings) setPlatformSettings(platSettings);
      if (customerRows) setCustomers(customerRows);
      if (staffRows) setStaffUsers(staffRows);
      if (auditRows) setAuditLogs(auditRows);

      if (failures.length > 0) {
        setErrorMsg(`Some back-office data failed to load — ${failures.join(' · ')}`);
      }
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [session, activeOutletId, canOrders, canInventory, canTransfers, canCustomers, canUsersManage, canAudit, handleApiError]);

  useEffect(() => {
    void loadScopedData();
  }, [loadScopedData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const target = tab === 'overview' ? '/backoffice' : `/backoffice/${tab}`;
    if (window.location.pathname !== target) {
      window.history.replaceState({}, '', target);
    }
  }, [tab]);

  const activeNavAllowed = navItems.find((n) => n.id === tab)?.allowed ?? false;

  useEffect(() => {
    // Wait for the session to hydrate: permissions are all false while it is
    // loading, and falling back too early would discard deep links such as
    // /backoffice/social.
    if (authLoading || !session) return;
    if (!activeNavAllowed && tab !== 'overview') {
      setTab('overview');
    }
  }, [authLoading, session, activeNavAllowed, tab]);

  if (!session || session.user.role === Role.Customer) {
    return (
      <Forbidden403View
        title={dict.auth.forbiddenTitle}
        body={dict.auth.forbiddenBody}
        actionLabel={dict.nav.signIn}
        onAction={onNavigateAuth}
      />
    );
  }

  const visibleOutlets =
    session.user.role === Role.Admin
      ? outlets
      : outlets.filter((o) => session.user.outletIds.includes(o.id));

  const visibleNavItems = navItems.filter((item) => item.allowed);
  const activeNav = navItems.find((n) => n.id === tab);

  const roleOutletLabel =
    session.user.role === Role.Admin
      ? dict.backoffice.allOutlets
      : formatOutletNames(session.user.outletIds, outlets, locale);

  const renderNavButton = (item: NavItem, variant: 'desktop' | 'mobile') => {
    const Icon = item.icon;
    const isActive = tab === item.id;
    const badgeCount = item.id === 'social' ? socialAwaiting : 0;
    const badgeText = badgeCount > 99 ? '99+' : formatCount(badgeCount);
    const awaitingLabel = socialInboxT.awaitingReply ?? 'Needs reply';
    const badge = badgeCount > 0 ? (
      <>
        <span
          className={`inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-wine px-1 text-[10px] font-semibold leading-4 tabular-nums text-white ${
            variant === 'desktop' ? 'ml-auto' : ''
          }`}
          aria-hidden="true"
        >
          {badgeText}
        </span>
        <span className="sr-only">
          ({awaitingLabel}: {formatCount(badgeCount)})
        </span>
      </>
    ) : null;
    if (variant === 'mobile') {
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => setTab(item.id)}
          aria-current={isActive ? 'page' : undefined}
          className={`relative flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
            isActive
              ? 'border-ink bg-ink text-ivory'
              : 'border-line bg-canvas text-secondary hover:border-line-strong hover:text-primary'
          }`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{item.label}</span>
          {badge}
        </button>
      );
    }
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setTab(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-md py-2 pl-3 pr-2.5 text-left text-[13px] font-medium transition-colors ${
          isActive
            ? 'bg-surface text-primary'
            : 'text-secondary hover:bg-surface hover:text-primary'
        }`}
      >
        {isActive && (
          <span className="absolute inset-y-1.5 left-0 w-0.5 bg-wine" aria-hidden="true" />
        )}
        <Icon
          className={`h-4 w-4 shrink-0 ${isActive ? 'text-wine' : 'text-secondary'}`}
          aria-hidden="true"
        />
        <span className="truncate">{item.label}</span>
        {badge}
      </button>
    );
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[224px_minmax(0,1fr)] xl:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 print:hidden">
        <div className="bo-card overflow-hidden">
          <div className="border-b border-line px-4 py-4">
            <p className="font-display text-2xl font-semibold leading-none tracking-[0.08em] text-primary">
              ALPONA
            </p>
            <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-secondary">
              {dict.backoffice.brandSubtitle}
            </p>
          </div>

          {/* Desktop grouped navigation */}
          <nav
            aria-label="Back-office navigation"
            className="hidden space-y-4 px-2 py-3 lg:block"
          >
            {navGroups.map((group) => {
              const items = group.ids
                .map((id) => visibleNavItems.find((item) => item.id === id))
                .filter((item): item is NavItem => Boolean(item));
              if (items.length === 0) return null;
              return (
                <div key={group.key} className="space-y-0.5">
                  {group.label && (
                    <p className="px-3 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-secondary">
                      {group.label}
                    </p>
                  )}
                  {items.map((item) => renderNavButton(item, 'desktop'))}
                </div>
              );
            })}
          </nav>

          {/* Mobile / tablet horizontal navigation */}
          <nav
            aria-label="Back-office navigation"
            className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 py-2.5 lg:hidden"
          >
            {visibleNavItems.map((item) => renderNavButton(item, 'mobile'))}
          </nav>

          <div className="space-y-0.5 border-t border-line bg-surface px-4 py-3">
            <p className="truncate text-[13px] font-semibold text-primary">{session.user.name}</p>
            <p className="truncate text-[11px] capitalize text-secondary">
              {session.user.role} · {roleOutletLabel}
            </p>
          </div>
        </div>
      </aside>

      <div className="min-w-0 space-y-6">
        <div className="bo-card flex flex-wrap items-center justify-between gap-4 px-4 py-3 print:hidden">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-secondary">
              {dict.backoffice.backOffice}
            </p>
            <p className="truncate text-sm font-medium text-primary">
              {activeNav?.label ?? dict.backoffice.overview}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="bo-outlet-scope"
              className="whitespace-nowrap text-xs font-medium text-secondary"
            >
              {dict.backoffice.outletScope}
            </label>
            <select
              id="bo-outlet-scope"
              value={activeOutletId}
              disabled={session.user.role === Role.Sales}
              onChange={(e) => setActiveOutletId(e.target.value)}
              className="field-input w-auto max-w-full py-1.5 text-xs"
            >
              {session.user.role === Role.Admin && (
                <option value="ALL">{dict.backoffice.allOutlets}</option>
              )}
              {visibleOutlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {errorMsg && (
          <ErrorBanner
            title="Service Error"
            body={errorMsg}
            onRetry={() => void loadScopedData()}
            retryLabel={dict.actions.retry}
          />
        )}

        {!activeNavAllowed ? (
          <Forbidden403View
            title={dict.auth.forbiddenTitle}
            body={dict.auth.forbiddenBody}
            actionLabel={dict.backoffice.overview}
            onAction={() => setTab('overview')}
          />
        ) : (
          <div className="space-y-6">
            {tab === 'overview' && (
              <BackOfficeOverview
                orders={orders}
                inventory={inventory}
                transfers={transfers}
                outlets={outlets}
                loading={loading}
                onOpenTab={(next) => setTab(next)}
                onOpenNewOrder={() => {
                  setPosPrefill(null);
                  setPosModalOpen(true);
                }}
              />
            )}

            {tab === 'orders' && (
              <BackOfficeOrdersView
                orders={orders}
                outlets={outlets}
                shipments={shipments}
                onRefresh={loadScopedData}
                onOpenNewOrder={() => {
                  setPosPrefill(null);
                  setPosModalOpen(true);
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'catalog' && (
              <BackOfficeCatalogView
                products={products}
                variants={variants}
                categories={categories}
                inventory={inventory}
                outlets={outlets}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'inventory' && (
              <BackOfficeInventoryView
                inventory={inventory}
                movements={movements}
                outlets={outlets}
                products={products}
                variants={variants}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'transfers' && (
              <BackOfficeTransfersView
                transfers={transfers}
                outlets={outlets}
                products={products}
                variants={variants}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'customers' && (
              <BackOfficeCustomersView
                customers={customers}
                orders={orders}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'returns' && <BackOfficeReturnsView />}

            {tab === 'marketing' && (
              <BackOfficeMarketingView products={products} />
            )}

            {tab === 'campaigns' && (
              <BackOfficeCampaignsView onError={(msg) => setErrorMsg(msg)} />
            )}

            {tab === 'cms' && (
              <BackOfficeCmsView onError={(msg) => setErrorMsg(msg)} />
            )}

            {tab === 'messages' && (
              <BackOfficeMessagesView session={session} outlets={outlets} />
            )}
            {tab === 'social' && (
              <BackOfficeSocialInbox
                session={session}
                outlets={outlets}
                activeOutletId={activeOutletId}
                refreshSignal={socialRefreshSignal}
                onCreateOrder={(prefill) => {
                  setPosPrefill(prefill);
                  setPosModalOpen(true);
                }}
              />
            )}

            {tab === 'reports' && (
              <BackOfficeReportsView
                orders={orders}
                products={products}
                variants={variants}
                categories={categories}
                outlets={outlets}
                shipments={shipments}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            {tab === 'payments' && <BackOfficePaymentsView session={session} />}

            {tab === 'audit' && (
              <BackOfficeAuditView
                logs={auditLogs}
                staffUsers={staffUsers}
                outlets={outlets}
              />
            )}

            {tab === 'settings' && (
              <BackOfficeSettingsView
                outlets={outlets}
                deliveryZones={deliveryZones}
                staffUsers={staffUsers}
                platformSettings={platformSettings}
                onRefresh={loadScopedData}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}
          </div>
        )}
      </div>

      <SocialPosOrderModal
        open={posModalOpen}
        onClose={() => {
          setPosModalOpen(false);
          setPosPrefill(null);
        }}
        outlets={outlets}
        initialOutletId={activeOutletId}
        inventory={inventory}
        products={products}
        variants={variants}
        prefill={posPrefill}
        onOrderCreated={async (bundle) => {
          setPosModalOpen(false);
          const hadConversation = Boolean(posPrefill?.sourceConversationId);
          setPosPrefill(null);
          if (hadConversation) setSocialRefreshSignal((n) => n + 1);
          await loadScopedData();
          setCreatedInvoiceBundle(bundle);
        }}
      />

      {createdInvoiceBundle && (
        <OrderInvoiceModal
          open={true}
          onClose={() => setCreatedInvoiceBundle(null)}
          order={createdInvoiceBundle.order}
          outlet={createdInvoiceBundle.outlet}
          invoice={createdInvoiceBundle.invoice}
          attempts={createdInvoiceBundle.attempts}
          initialFormat={
            createdInvoiceBundle.order.channel === OrderChannel.Pos ? 'thermal' : 'a4'
          }
        />
      )}
    </div>
  );
}
