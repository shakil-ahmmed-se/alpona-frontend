/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import {
  OrderChannel,
  Role,
  type InventoryItem,
  type Order,
  type Outlet,
  type StockTransfer,
} from '../../shared/types/domain';
import { computeBackOfficeMetrics } from './backofficeAnalytics';

const CHANNEL_LABELS: Record<OrderChannel, string> = {
  [OrderChannel.Web]: 'Web Store',
  [OrderChannel.Pos]: 'POS Counter',
  [OrderChannel.Facebook]: 'Facebook',
  [OrderChannel.Whatsapp]: 'WhatsApp',
  [OrderChannel.Instagram]: 'Instagram',
  [OrderChannel.Phone]: 'Phone',
};

interface BackOfficeOverviewProps {
  orders: Order[];
  inventory: InventoryItem[];
  transfers: StockTransfer[];
  outlets: Outlet[];
  loading: boolean;
  onOpenTab: (tab: 'orders' | 'inventory' | 'transfers') => void;
  onOpenNewOrder: () => void;
}

export function BackOfficeOverview({
  orders,
  inventory,
  transfers,
  outlets,
  loading,
  onOpenTab,
  onOpenNewOrder,
}: BackOfficeOverviewProps) {
  const { session } = useAuth();
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const canSocialPos = useCan('order:create:social');
  const canTransfers = useCan('inventory:transfer:request');
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);

  const metrics = useMemo(() => {
    if (!session) return null;
    return computeBackOfficeMetrics({
      orders,
      inventory,
      transfers,
      user: session.user,
    });
  }, [orders, inventory, transfers, session]);

  if (!session || !metrics) return null;

  const isSales = session.user.role === Role.Sales;
  const maxDailyRevenue = Math.max(1, ...metrics.dailyRevenue.map((b) => b.revenuePoisha));
  const hoveredBucket =
    metrics.dailyRevenue.find((b) => b.dateKey === hoveredDayKey) ??
    metrics.dailyRevenue[metrics.dailyRevenue.length - 1];

  const outletNameById = new Map(
    outlets.map((o) => [o.id, locale === 'bn' ? o.nameBn : o.nameEn]),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
            {dict.backoffice.overview}
          </h1>
          <p className="mt-1 text-xs capitalize text-secondary">
            {session.user.role} ·{' '}
            {session.user.outletIds.map((id) => outletNameById.get(id) ?? id).join(' / ')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canSocialPos && (
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.backoffice.newSocialPos}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
        <div className="bo-card space-y-1 p-5">
          <p className="text-xs text-secondary">
            {isSales ? dict.backoffice.kpis.ownOrders : dict.backoffice.kpis.scopedOrders}
          </p>
          <p className="font-sans text-2xl font-semibold text-primary">
            {loading ? '—' : formatCount(isSales ? metrics.ownOrderCount : metrics.scopedOrderCount)}
          </p>
          {isSales && (
            <p className="text-[11px] text-secondary">
              {dict.backoffice.kpis.scopedOrders}: {formatCount(metrics.scopedOrderCount)}
            </p>
          )}
        </div>

        <div className="bo-card space-y-1 p-5">
          <p className="text-xs text-secondary">
            {isSales ? dict.backoffice.kpis.ownRevenue : dict.backoffice.kpis.paidRevenue}
          </p>
          <p className="font-sans text-2xl font-semibold text-wine">
            {loading ? '—' : formatPrice(isSales ? metrics.ownRevenuePoisha : metrics.paidRevenuePoisha)}
          </p>
          <p className="text-[11px] text-secondary">
            {dict.backoffice.kpis.codReceivable}: {formatPrice(metrics.codPendingPoisha)}
          </p>
        </div>

        <div className="bo-card space-y-1 p-5">
          <p className="text-xs text-secondary">{dict.backoffice.kpis.pendingFulfillment}</p>
          <p className="font-sans text-2xl font-semibold text-primary">
            {loading ? '—' : formatCount(metrics.pendingFulfillmentCount)}
          </p>
          <button
            type="button"
            onClick={() => onOpenTab('orders')}
            className="inline-flex cursor-pointer items-center gap-1 pt-0.5 text-[11px] font-medium text-wine hover:text-wine-deep"
          >
            {dict.backoffice.orders}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        <div className="bo-card space-y-1 p-5">
          <p className="text-xs text-secondary">{dict.backoffice.kpis.lowStock}</p>
          <p className="font-sans text-2xl font-semibold text-warning">
            {loading ? '—' : formatCount(metrics.lowStockCount)}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-secondary">
            <button
              type="button"
              onClick={() => onOpenTab('inventory')}
              className="cursor-pointer whitespace-nowrap font-medium text-wine hover:text-wine-deep"
            >
              {dict.backoffice.inventory}
            </button>
            {canTransfers && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onOpenTab('transfers')}
                  className="cursor-pointer whitespace-nowrap font-medium text-secondary hover:text-primary"
                >
                  {formatCount(metrics.pendingTransferCount)} {dict.backoffice.transfers}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="bo-card min-w-0 space-y-4 p-6 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-sans text-sm font-semibold text-primary">
              {dict.backoffice.charts.revenueTrend}
            </h2>
            {hoveredBucket && (
              <span className="font-mono text-xs tabular-nums text-secondary">
                {hoveredBucket.dateKey} · {formatPrice(hoveredBucket.revenuePoisha)} (
                {formatCount(hoveredBucket.orderCount)})
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <div
              className="flex h-44 min-w-[440px] items-end gap-1.5 border-b border-line pb-2 pt-4"
              role="img"
              aria-label={dict.backoffice.charts.revenueTrend}
            >
              {metrics.dailyRevenue.map((bucket) => {
                const heightPct = Math.max(
                  bucket.revenuePoisha > 0 ? 8 : 2,
                  Math.round((bucket.revenuePoisha / maxDailyRevenue) * 100),
                );
                const isSelected = hoveredBucket?.dateKey === bucket.dateKey;
                return (
                  <button
                    key={bucket.dateKey}
                    type="button"
                    onMouseEnter={() => setHoveredDayKey(bucket.dateKey)}
                    onFocus={() => setHoveredDayKey(bucket.dateKey)}
                    onClick={() => setHoveredDayKey(bucket.dateKey)}
                    aria-label={`${bucket.dateKey}: ${formatPrice(bucket.revenuePoisha)}`}
                    className="group flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1.5 focus:outline-none"
                  >
                    <div
                      className={`w-full rounded-t-sm transition-colors ${
                        bucket.revenuePoisha === 0
                          ? 'bg-surface-strong'
                          : isSelected
                            ? 'bg-wine'
                            : 'bg-wine/70 group-hover:bg-wine'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="whitespace-nowrap font-mono text-[10px] text-secondary">
                      {bucket.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="bo-card min-w-0 space-y-4 p-6 lg:col-span-5">
          <h2 className="font-sans text-sm font-semibold text-primary">
            {dict.backoffice.charts.channelMix}
          </h2>
          <div className="space-y-3 tabular-nums">
            {metrics.channelMix.map((row) => (
              <div key={row.channel} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="whitespace-nowrap font-medium text-primary">
                    {CHANNEL_LABELS[row.channel]}
                  </span>
                  <span className="whitespace-nowrap text-secondary">
                    {formatCount(row.orderCount)} · {formatPrice(row.revenuePoisha)} ({row.sharePercent}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-strong">
                  <div
                    className="h-full rounded-full bg-wine transition-all"
                    style={{ width: `${Math.max(row.orderCount > 0 ? 4 : 0, row.sharePercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="bo-card min-w-0 space-y-4 p-6 lg:col-span-5">
          <h2 className="font-sans text-sm font-semibold text-primary">
            {dict.backoffice.charts.topProducts}
          </h2>
          <div className="overflow-x-auto">
            <table className="bo-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Style / SKU</th>
                  <th scope="col" className="text-right">Sold</th>
                  <th scope="col" className="text-right">Sales</th>
                </tr>
              </thead>
              <tbody>
                {metrics.topProducts.map((prod) => (
                  <tr key={prod.sku}>
                    <td className="pr-3">
                      <p className="max-w-[190px] truncate font-medium text-primary">
                        {prod.productName}
                      </p>
                      <p className="font-mono text-[11px] text-secondary">{prod.sku}</p>
                    </td>
                    <td className="whitespace-nowrap pr-3 text-right text-secondary">
                      {formatCount(prod.unitsSold)} {dict.backoffice.charts.units}
                    </td>
                    <td className="whitespace-nowrap text-right font-medium text-primary">
                      {formatPrice(prod.revenuePoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bo-card min-w-0 space-y-4 p-6 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-sans text-sm font-semibold text-primary">
              {dict.backoffice.orders}
            </h2>
            <button
              type="button"
              onClick={() => onOpenTab('orders')}
              className="cursor-pointer text-xs font-medium text-wine hover:text-wine-deep"
            >
              {dict.backoffice.ordersView.title} →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="bo-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Channel</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 6).map((order) => (
                  <tr key={order.id}>
                    <td className="whitespace-nowrap pr-3 font-mono text-primary">
                      {order.orderNumber}
                    </td>
                    <td className="whitespace-nowrap pr-3 capitalize text-secondary">
                      {order.channel} · {outletNameById.get(order.outletId) ?? order.outletId}
                    </td>
                    <td className="whitespace-nowrap pr-3 capitalize text-secondary">
                      {order.fulfillmentStatus} · {order.paymentStatus}
                    </td>
                    <td className="whitespace-nowrap text-right font-medium text-primary">
                      {formatPrice(order.grandTotalPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
