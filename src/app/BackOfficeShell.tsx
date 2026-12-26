/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  MessageSquare,
} from 'lucide-react';
import { useAuth, useCan } from './authContext';
import { useI18n } from './i18n';
import type { Permission } from '../features/auth-rbac/permissions';
import { BackOfficeAuditView } from '../features/backoffice/BackOfficeAuditView';
import { BackOfficeCatalogView } from '../features/backoffice/BackOfficeCatalogView';
import { BackOfficeCustomersView } from '../features/backoffice/BackOfficeCustomersView';
import { BackOfficeInventoryView } from '../features/backoffice/BackOfficeInventoryView';
import { BackOfficeMarketingView } from '../features/backoffice/BackOfficeMarketingView';
import { BackOfficeMessagesView } from '../features/backoffice/BackOfficeMessagesView';
import { BackOfficeOrdersView } from '../features/backoffice/BackOfficeOrdersView';
import { BackOfficeOverview } from '../features/backoffice/BackOfficeOverview';
import { BackOfficeReportsView } from '../features/backoffice/BackOfficeReportsView';
import { BackOfficeSettingsView } from '../features/backoffice/BackOfficeSettingsView';
import { BackOfficeTransfersView } from '../features/backoffice/BackOfficeTransfersView';
import { formatOutletNames } from '../features/backoffice/backofficePagination';
import { SocialPosOrderModal } from '../features/backoffice/SocialPosOrderModal';
import { OrderInvoiceModal } from '../features/checkout/OrderInvoiceModal';
import { repositories } from '../services/repositories';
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
  | 'catalog'
  | 'inventory'
  | 'transfers'
  | 'customers'
  | 'marketing'
  | 'messages'
  | 'reports'
  | 'audit'
  | 'settings';

interface BackOfficeShellProps {
  onNavigateAuth: () => void;
}

export function BackOfficeShell({ onNavigateAuth }: BackOfficeShellProps) {
  const { session, activeOutletId, setActiveOutletId, handleApiError } = useAuth();
  const { locale, dict } = useI18n();

  const [tab, setTab] = useState<BackOfficeTab>('overview');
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
  const [createdInvoiceBundle, setCreatedInvoiceBundle] = useState<OrderTrackingBundle | null>(null);

  const canOrders = useCan('order:read:outlet');
  const canCatalogManage = useCan('catalog:update');
  const canInventory = useCan('inventory:read:outlet');
  const canTransfers = useCan('inventory:transfer:request');
  const canCustomers = useCan('customer:read');
  const canOutletReports = useCan('report:view:outlet');
  const canGlobalReports = useCan('report:view:global');
  const canAudit = useCan('audit:read');
  const canSettings = useCan('settings:payments:manage');
  const canUsersManage = useCan('settings:users:manage');

  const navItems: Array<{
    id: BackOfficeTab;
    label: string;
    allowed: boolean;
    permission: Permission;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: dict.backoffice.overview, allowed: true, permission: 'report:view:sales_own', icon: LayoutDashboard },
    { id: 'orders', label: dict.backoffice.orders, allowed: canOrders, permission: 'order:read:outlet', icon: ClipboardList },
    { id: 'catalog', label: dict.backoffice.catalog, allowed: canCatalogManage, permission: 'catalog:update', icon: ShoppingBag },
    { id: 'inventory', label: dict.backoffice.inventory, allowed: canInventory, permission: 'inventory:read:outlet', icon: Package },
    { id: 'transfers', label: dict.backoffice.transfers, allowed: canTransfers, permission: 'inventory:transfer:request', icon: ArrowLeftRight },
    { id: 'customers', label: dict.backoffice.customers, allowed: canCustomers, permission: 'customer:read', icon: Users },
    { id: 'marketing', label: locale === 'bn' ? 'কুপন ও রিভিউ' : 'Coupons & Reviews', allowed: canCatalogManage || canSettings, permission: 'catalog:update', icon: Tag },
    { id: 'messages', label: locale === 'bn' ? 'বার্তা' : 'Messages', allowed: true, permission: 'contact:read', icon: MessageSquare },
    { id: 'reports', label: dict.backoffice.reports, allowed: canOutletReports || canGlobalReports, permission: 'report:view:outlet', icon: BarChart3 },
    { id: 'audit', label: dict.backoffice.audit, allowed: canAudit, permission: 'audit:read', icon: ScrollText },
    { id: 'settings', label: dict.backoffice.settings, allowed: canSettings, permission: 'settings:payments:manage', icon: Settings },
  ];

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
  }, [session, activeOutletId, canTransfers, canCustomers, canUsersManage, canAudit, handleApiError]);

  useEffect(() => {
    void loadScopedData();
  }, [loadScopedData]);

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

  const activeNavAllowed = navItems.find((n) => n.id === tab)?.allowed ?? false;

  useEffect(() => {
    if (!activeNavAllowed && tab !== 'overview') {
      setTab('overview');
    }
  }, [activeNavAllowed, tab]);

  const roleOutletLabel =
    session.user.role === Role.Admin
      ? dict.backoffice.allOutlets
      : formatOutletNames(session.user.outletIds, outlets, locale);

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-start">
      <aside className="lg:col-span-3 min-w-0 bg-white border border-stone-200 rounded-xl p-4 space-y-4 print:hidden">
        <div className="pb-3 border-b border-stone-100 space-y-1">
          <p className="text-sm font-semibold text-stone-900">{session.user.name}</p>
          <p className="text-xs text-stone-500 capitalize">
            {session.user.role} · {roleOutletLabel}
          </p>
        </div>

        <nav
          aria-label="Back-office navigation"
          className="flex lg:flex-col gap-1.5 lg:gap-1 overflow-x-auto pb-1 lg:pb-0"
        >
          {navItems
            .filter((item) => item.allowed)
            .map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`shrink-0 lg:w-full flex items-center gap-2.5 px-3 py-2 text-xs lg:text-sm font-medium rounded-lg transition-colors cursor-pointer text-left whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-700 text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>
      </aside>

      <div className="lg:col-span-9 min-w-0 space-y-6">
        <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <label htmlFor="bo-outlet-scope" className="text-xs font-medium text-stone-500 whitespace-nowrap">
              {dict.backoffice.outletScope}
            </label>
            <select
              id="bo-outlet-scope"
              value={activeOutletId}
              disabled={session.user.role === Role.Sales}
              onChange={(e) => setActiveOutletId(e.target.value)}
              className="max-w-full px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg text-stone-900 disabled:bg-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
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
                onOpenNewOrder={() => setPosModalOpen(true)}
              />
            )}

            {tab === 'orders' && (
              <BackOfficeOrdersView
                orders={orders}
                outlets={outlets}
                shipments={shipments}
                onRefresh={loadScopedData}
                onOpenNewOrder={() => setPosModalOpen(true)}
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

            {tab === 'marketing' && (
              <BackOfficeMarketingView products={products} />
            )}

            {tab === 'messages' && (
              <BackOfficeMessagesView session={session} outlets={outlets} />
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
        onClose={() => setPosModalOpen(false)}
        outlets={outlets}
        initialOutletId={activeOutletId}
        inventory={inventory}
        products={products}
        variants={variants}
        onOrderCreated={async (bundle) => {
          setPosModalOpen(false);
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
