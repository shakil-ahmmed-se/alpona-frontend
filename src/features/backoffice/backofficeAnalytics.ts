/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  Role,
  StockTransferStatus,
  type InventoryItem,
  type Order,
  type Poisha,
  type StockTransfer,
  type User,
} from '../../shared/types/domain';

export interface ChannelMixRow {
  channel: OrderChannel;
  orderCount: number;
  revenuePoisha: Poisha;
  sharePercent: number;
}

export interface DailyRevenueBucket {
  dateKey: string;
  label: string;
  orderCount: number;
  revenuePoisha: Poisha;
}

export interface TopSellingProductRow {
  sku: string;
  productName: string;
  unitsSold: number;
  revenuePoisha: Poisha;
}

export interface BackOfficeMetrics {
  scopedOrderCount: number;
  ownOrderCount: number;
  ownRevenuePoisha: Poisha;
  paidRevenuePoisha: Poisha;
  codPendingPoisha: Poisha;
  pendingFulfillmentCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  pendingTransferCount: number;
  channelMix: ChannelMixRow[];
  dailyRevenue: DailyRevenueBucket[];
  topProducts: TopSellingProductRow[];
}

export function computeBackOfficeMetrics(params: {
  orders: ReadonlyArray<Order>;
  inventory: ReadonlyArray<InventoryItem>;
  transfers: ReadonlyArray<StockTransfer>;
  user: Pick<User, 'id' | 'role'>;
  referenceDateIso?: string;
}): BackOfficeMetrics {
  const { orders, inventory, transfers, user } = params;

  const nonCancelled = orders.filter(
    (o) =>
      o.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled &&
      o.fulfillmentStatus !== OrderFulfillmentStatus.Refunded,
  );

  const ownOrders = nonCancelled.filter((o) => o.staffId === user.id);
  const ownRevenuePoisha = ownOrders.reduce(
    (sum, o) => sum + (o.paymentStatus === OrderPaymentStatus.Paid ? o.grandTotalPoisha : 0),
    0,
  );

  const paidRevenuePoisha = nonCancelled.reduce(
    (sum, o) => sum + (o.paymentStatus === OrderPaymentStatus.Paid ? o.grandTotalPoisha : 0),
    0,
  );

  const codPendingPoisha = nonCancelled.reduce(
    (sum, o) => sum + (o.paymentStatus === OrderPaymentStatus.CodPending ? o.grandTotalPoisha : 0),
    0,
  );

  const pendingFulfillmentCount = orders.filter(
    (o) =>
      o.fulfillmentStatus === OrderFulfillmentStatus.Pending ||
      o.fulfillmentStatus === OrderFulfillmentStatus.Confirmed ||
      o.fulfillmentStatus === OrderFulfillmentStatus.Packed,
  ).length;

  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const row of inventory) {
    const available = Math.max(0, row.onHand - row.reserved);
    if (available === 0) {
      outOfStockCount += 1;
    }
    if (available <= row.reorderLevel) {
      lowStockCount += 1;
    }
  }

  const pendingTransferCount = transfers.filter(
    (t) =>
      t.status === StockTransferStatus.Requested ||
      t.status === StockTransferStatus.Approved ||
      t.status === StockTransferStatus.InTransit,
  ).length;

  const channelTotals = new Map<OrderChannel, { count: number; revenue: Poisha }>();
  for (const ch of Object.values(OrderChannel)) {
    channelTotals.set(ch, { count: 0, revenue: 0 });
  }
  for (const order of nonCancelled) {
    const entry = channelTotals.get(order.channel) ?? { count: 0, revenue: 0 };
    entry.count += 1;
    if (order.paymentStatus === OrderPaymentStatus.Paid || order.paymentStatus === OrderPaymentStatus.CodPending) {
      entry.revenue += order.grandTotalPoisha;
    }
    channelTotals.set(order.channel, entry);
  }
  const totalMixCount = Math.max(1, nonCancelled.length);
  const channelMix: ChannelMixRow[] = Array.from(channelTotals.entries())
    .map(([channel, stats]) => ({
      channel,
      orderCount: stats.count,
      revenuePoisha: stats.revenue,
      sharePercent: Math.round((stats.count / totalMixCount) * 100),
    }))
    .sort((a, b) => b.revenuePoisha - a.revenuePoisha || b.orderCount - a.orderCount);

  const latestOrderMs = nonCancelled.reduce((max, o) => {
    const ts = Date.parse(o.createdAt);
    return Number.isFinite(ts) && ts > max ? ts : max;
  }, 0);
  const anchorMs = params.referenceDateIso
    ? Date.parse(params.referenceDateIso)
    : latestOrderMs || Date.now();

  const buckets = new Map<string, DailyRevenueBucket>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(anchorMs - offset * 86400000);
    const dateKey = d.toISOString().slice(0, 10);
    const label = `${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
    buckets.set(dateKey, { dateKey, label, orderCount: 0, revenuePoisha: 0 });
  }
  for (const order of nonCancelled) {
    const key = order.createdAt.slice(0, 10);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.orderCount += 1;
      if (order.paymentStatus === OrderPaymentStatus.Paid || order.paymentStatus === OrderPaymentStatus.CodPending) {
        bucket.revenuePoisha += order.grandTotalPoisha;
      }
    }
  }

  const skuMap = new Map<string, TopSellingProductRow>();
  for (const order of nonCancelled) {
    for (const item of order.items) {
      const existing = skuMap.get(item.sku) ?? {
        sku: item.sku,
        productName: item.productName,
        unitsSold: 0,
        revenuePoisha: 0,
      };
      existing.unitsSold += item.qty;
      existing.revenuePoisha += item.lineTotalPoisha;
      skuMap.set(item.sku, existing);
    }
  }
  const topProducts = Array.from(skuMap.values())
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenuePoisha - a.revenuePoisha)
    .slice(0, 5);

  return {
    scopedOrderCount: orders.length,
    ownOrderCount: user.role === Role.Sales ? ownOrders.length : nonCancelled.length,
    ownRevenuePoisha: user.role === Role.Sales ? ownRevenuePoisha : paidRevenuePoisha,
    paidRevenuePoisha,
    codPendingPoisha,
    pendingFulfillmentCount,
    lowStockCount,
    outOfStockCount,
    pendingTransferCount,
    channelMix,
    dailyRevenue: Array.from(buckets.values()),
    topProducts,
  };
}
