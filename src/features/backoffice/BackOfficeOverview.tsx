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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.overview}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5 capitalize">
            {session.user.role} ·{' '}
            {session.user.outletIds.map((id) => outletNameById.get(id) ?? id).join(' / ')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canSocialPos && (
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {dict.backoffice.newSocialPos}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-stone-500">
            {isSales ? dict.backoffice.kpis.ownOrders : dict.backoffice.kpis.scopedOrders}
          </p>
          <p className="text-2xl font-semibold text-stone-900">
            {loading ? '—' : formatCount(isSales ? metrics.ownOrderCount : metrics.scopedOrderCount)}
          </p>
          {isSales && (
            <p className="text-[11px] text-stone-500">
              {dict.backoffice.kpis.scopedOrders}: {formatCount(metrics.scopedOrderCount)}
            </p>
          )}
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-stone-500">
            {isSales ? dict.backoffice.kpis.ownRevenue : dict.backoffice.kpis.paidRevenue}
          </p>
          <p className="text-2xl font-semibold text-teal-700">
            {loading ? '—' : formatPrice(isSales ? metrics.ownRevenuePoisha : metrics.paidRevenuePoisha)}
          </p>
          <p className="text-[11px] text-stone-500">
            {dict.backoffice.kpis.codReceivable}: {formatPrice(metrics.codPendingPoisha)}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-stone-500">{dict.backoffice.kpis.pendingFulfillment}</p>
          <p className="text-2xl font-semibold text-stone-900">
            {loading ? '—' : formatCount(metrics.pendingFulfillmentCount)}
          </p>
          <button
            type="button"
            onClick={() => onOpenTab('orders')}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 cursor-pointer pt-0.5"
          >
            {dict.backoffice.orders}
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-stone-500">{dict.backoffice.kpis.lowStock}</p>
          <p className="text-2xl font-semibold text-amber-700">
            {loading ? '—' : formatCount(metrics.lowStockCount)}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500 pt-0.5">
            <button
              type="button"
              onClick={() => onOpenTab('inventory')}
              className="font-medium text-teal-700 hover:text-teal-800 cursor-pointer whitespace-nowrap"
            >
              {dict.backoffice.inventory}
            </button>
            {canTransfers && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onOpenTab('transfers')}
                  className="font-medium text-stone-600 hover:text-stone-900 cursor-pointer whitespace-nowrap"
                >
                  {formatCount(metrics.pendingTransferCount)} {dict.backoffice.transfers}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 min-w-0 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.charts.revenueTrend}
            </h2>
            {hoveredBucket && (
              <span className="text-xs font-mono text-stone-600 tabular-nums">
                {hoveredBucket.dateKey} · {formatPrice(hoveredBucket.revenuePoisha)} (
                {formatCount(hoveredBucket.orderCount)})
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <div
              className="min-w-[440px] h-44 flex items-end gap-1.5 pt-4 border-b border-stone-200 pb-2"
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
                    className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group cursor-pointer focus:outline-none"
                  >
                    <div
                      className={`w-full rounded-t transition-colors ${
                        bucket.revenuePoisha === 0
                          ? 'bg-stone-200'
                          : isSelected
                            ? 'bg-teal-700'
                            : 'bg-teal-600/80 group-hover:bg-teal-700'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="text-[10px] font-mono text-stone-500 whitespace-nowrap">
                      {bucket.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 min-w-0 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900">
            {dict.backoffice.charts.channelMix}
          </h2>
          <div className="space-y-3 tabular-nums">
            {metrics.channelMix.map((row) => (
              <div key={row.channel} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-stone-800 whitespace-nowrap">
                    {CHANNEL_LABELS[row.channel]}
                  </span>
                  <span className="text-stone-600 whitespace-nowrap">
                    {formatCount(row.orderCount)} · {formatPrice(row.revenuePoisha)} ({row.sharePercent}%)
                  </span>
                </div>
                <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full transition-all"
                    style={{ width: `${Math.max(row.orderCount > 0 ? 4 : 0, row.sharePercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 min-w-0 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900">
            {dict.backoffice.charts.topProducts}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2 pr-3 font-medium">Style / SKU</th>
                  <th className="py-2 pr-3 text-right font-medium">Sold</th>
                  <th className="py-2 text-right font-medium">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {metrics.topProducts.map((prod) => (
                  <tr key={prod.sku}>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-stone-900 truncate max-w-[190px]">
                        {prod.productName}
                      </p>
                      <p className="font-mono text-[11px] text-stone-500">{prod.sku}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-stone-700">
                      {formatCount(prod.unitsSold)} {dict.backoffice.charts.units}
                    </td>
                    <td className="py-2.5 text-right font-medium text-stone-900">
                      {formatPrice(prod.revenuePoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-7 min-w-0 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.orders}
            </h2>
            <button
              type="button"
              onClick={() => onOpenTab('orders')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
            >
              {dict.backoffice.ordersView.title} →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2 pr-3 font-medium">Order</th>
                  <th className="py-2 pr-3 font-medium">Channel</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.slice(0, 6).map((order) => (
                  <tr key={order.id}>
                    <td className="py-2.5 pr-3 font-mono text-stone-900">
                      {order.orderNumber}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-stone-700">
                      {order.channel} · {outletNameById.get(order.outletId) ?? order.outletId}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-stone-700">
                      {order.fulfillmentStatus} · {order.paymentStatus}
                    </td>
                    <td className="py-2.5 text-right font-medium text-stone-900">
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
