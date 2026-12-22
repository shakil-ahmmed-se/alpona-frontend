/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  type Category,
  type Order,
  type OrderChannel,
  type Outlet,
  type Poisha,
  type Product,
  type Shipment,
  type Variant,
} from '../../shared/types/domain';
import { formatBdt } from '../../shared/utils/money';

export interface OutletReportRow {
  outletId: string;
  outletName: string;
  orderCount: number;
  paidRevenuePoisha: Poisha;
  codPendingPoisha: Poisha;
  refundedCount: number;
}

export interface CategoryReportRow {
  categoryId: string;
  categoryName: string;
  unitsSold: number;
  grossRevenuePoisha: Poisha;
}

export interface ChannelReportRow {
  channel: OrderChannel;
  orderCount: number;
  revenuePoisha: Poisha;
}

export interface SkuReportRow {
  sku: string;
  productName: string;
  variantLabel: string;
  unitsSold: number;
  revenuePoisha: Poisha;
  estimatedMarginPoisha: Poisha;
}

export interface DetailedBackOfficeReport {
  rangeDays: number;
  totalOrders: number;
  paidRevenuePoisha: Poisha;
  estimatedCogsPoisha: Poisha;
  grossMarginPoisha: Poisha;
  codPendingPoisha: Poisha;
  refundedTotalPoisha: Poisha;
  outletRows: OutletReportRow[];
  categoryRows: CategoryReportRow[];
  channelRows: ChannelReportRow[];
  topSkus: SkuReportRow[];
  pendingCodShipmentsCount: number;
  reconciledCodShipmentsCount: number;
}

export function buildDetailedReport(params: {
  orders: ReadonlyArray<Order>;
  products: ReadonlyArray<Product>;
  variants: ReadonlyArray<Variant>;
  categories: ReadonlyArray<Category>;
  outlets: ReadonlyArray<Outlet>;
  shipments: ReadonlyArray<Shipment>;
  rangeDays: number;
  referenceNowMs?: number;
}): DetailedBackOfficeReport {
  const nowMs =
    params.referenceNowMs ??
    params.orders.reduce((max, o) => Math.max(max, Date.parse(o.createdAt)), Date.now());
  const cutoffMs = nowMs - params.rangeDays * 86400000;

  const filteredOrders = params.orders.filter((o) => Date.parse(o.createdAt) >= cutoffMs);
  const variantById = new Map(params.variants.map((v) => [v.id, v]));
  const productById = new Map(params.products.map((p) => [p.id, p]));
  const categoryById = new Map(params.categories.map((c) => [c.id, c]));

  let paidRevenuePoisha = 0;
  let estimatedCogsPoisha = 0;
  let codPendingPoisha = 0;
  let refundedTotalPoisha = 0;

  const outletMap = new Map<string, OutletReportRow>();
  for (const outlet of params.outlets) {
    outletMap.set(outlet.id, {
      outletId: outlet.id,
      outletName: outlet.nameEn,
      orderCount: 0,
      paidRevenuePoisha: 0,
      codPendingPoisha: 0,
      refundedCount: 0,
    });
  }

  const categoryMap = new Map<string, CategoryReportRow>();
  const channelMap = new Map<OrderChannel, ChannelReportRow>();
  const skuMap = new Map<string, SkuReportRow>();

  for (const order of filteredOrders) {
    const outRow = outletMap.get(order.outletId) ?? {
      outletId: order.outletId,
      outletName: order.outletId,
      orderCount: 0,
      paidRevenuePoisha: 0,
      codPendingPoisha: 0,
      refundedCount: 0,
    };
    outRow.orderCount += 1;

    const isPaid = order.paymentStatus === OrderPaymentStatus.Paid;
    const isCodPending =
      order.paymentStatus === OrderPaymentStatus.CodPending &&
      order.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled;

    if (isPaid) {
      paidRevenuePoisha += order.grandTotalPoisha;
      outRow.paidRevenuePoisha += order.grandTotalPoisha;
    } else if (isCodPending) {
      codPendingPoisha += order.grandTotalPoisha;
      outRow.codPendingPoisha += order.grandTotalPoisha;
    }

    if (order.paymentStatus === OrderPaymentStatus.Refunded) {
      refundedTotalPoisha += order.grandTotalPoisha;
      outRow.refundedCount += 1;
    }
    outletMap.set(order.outletId, outRow);

    if (order.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled) {
      const chRow = channelMap.get(order.channel) ?? {
        channel: order.channel,
        orderCount: 0,
        revenuePoisha: 0,
      };
      chRow.orderCount += 1;
      chRow.revenuePoisha += order.grandTotalPoisha;
      channelMap.set(order.channel, chRow);

      for (const item of order.items) {
        const variant = variantById.get(item.variantId);
        const product = variant ? productById.get(variant.productId) : undefined;
        const unitCost = variant?.costPoisha ?? Math.round(item.unitPricePoisha * 0.58);
        const itemCogs = unitCost * item.qty;
        if (isPaid) {
          estimatedCogsPoisha += itemCogs;
        }

        const cat = product ? categoryById.get(product.categoryId) : undefined;
        const catId = cat?.id ?? 'uncategorized';
        const catRow = categoryMap.get(catId) ?? {
          categoryId: catId,
          categoryName: cat?.nameEn ?? 'Other',
          unitsSold: 0,
          grossRevenuePoisha: 0,
        };
        catRow.unitsSold += item.qty;
        catRow.grossRevenuePoisha += item.lineTotalPoisha;
        categoryMap.set(catId, catRow);

        const skuRow = skuMap.get(item.sku) ?? {
          sku: item.sku,
          productName: item.productName,
          variantLabel: `${item.colorName} / ${item.size}`,
          unitsSold: 0,
          revenuePoisha: 0,
          estimatedMarginPoisha: 0,
        };
        skuRow.unitsSold += item.qty;
        skuRow.revenuePoisha += item.lineTotalPoisha;
        skuRow.estimatedMarginPoisha += item.lineTotalPoisha - itemCogs;
        skuMap.set(item.sku, skuRow);
      }
    }
  }

  const orderIdSet = new Set(filteredOrders.map((o) => o.id));
  const scopedShipments = params.shipments.filter(
    (s) => orderIdSet.has(s.orderId) && s.codAmountPoisha > 0,
  );
  const pendingCodShipmentsCount = scopedShipments.filter((s) => !s.codReconciled).length;
  const reconciledCodShipmentsCount = scopedShipments.filter((s) => s.codReconciled).length;

  return {
    rangeDays: params.rangeDays,
    totalOrders: filteredOrders.length,
    paidRevenuePoisha,
    estimatedCogsPoisha,
    grossMarginPoisha: Math.max(0, paidRevenuePoisha - estimatedCogsPoisha),
    codPendingPoisha,
    refundedTotalPoisha,
    outletRows: Array.from(outletMap.values()).filter((r) => r.orderCount > 0),
    categoryRows: Array.from(categoryMap.values()).sort(
      (a, b) => b.grossRevenuePoisha - a.grossRevenuePoisha,
    ),
    channelRows: Array.from(channelMap.values()).sort((a, b) => b.revenuePoisha - a.revenuePoisha),
    topSkus: Array.from(skuMap.values())
      .sort((a, b) => b.revenuePoisha - a.revenuePoisha)
      .slice(0, 10),
    pendingCodShipmentsCount,
    reconciledCodShipmentsCount,
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function formatReportCsv(report: DetailedBackOfficeReport): string {
  const lines: string[] = [];
  lines.push(['Alpona Back-Office Sales & Inventory Report', `Last ${report.rangeDays} Days`].map(escapeCsvCell).join(','));
  lines.push(['Total Orders', report.totalOrders].map(escapeCsvCell).join(','));
  lines.push(['Paid Revenue (BDT)', (report.paidRevenuePoisha / 100).toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['Estimated Gross Margin (BDT)', (report.grossMarginPoisha / 100).toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['COD Pending (BDT)', (report.codPendingPoisha / 100).toFixed(2)].map(escapeCsvCell).join(','));
  lines.push('');

  lines.push(['Outlet Breakdown', 'Orders', 'Paid Revenue (BDT)', 'COD Pending (BDT)', 'Refunded Orders'].map(escapeCsvCell).join(','));
  for (const row of report.outletRows) {
    lines.push(
      [
        row.outletName,
        row.orderCount,
        (row.paidRevenuePoisha / 100).toFixed(2),
        (row.codPendingPoisha / 100).toFixed(2),
        row.refundedCount,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push(['Channel Breakdown', 'Orders', 'Gross Revenue (BDT)'].map(escapeCsvCell).join(','));
  for (const row of report.channelRows) {
    lines.push(
      [row.channel.toUpperCase(), row.orderCount, (row.revenuePoisha / 100).toFixed(2)]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push(['Top SKUs', 'Product', 'Variant', 'Units Sold', 'Revenue (BDT)', 'Est Margin (BDT)'].map(escapeCsvCell).join(','));
  for (const sku of report.topSkus) {
    lines.push(
      [
        sku.sku,
        sku.productName,
        sku.variantLabel,
        sku.unitsSold,
        (sku.revenuePoisha / 100).toFixed(2),
        (sku.estimatedMarginPoisha / 100).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return `\uFEFF${lines.join('\n')}`;
}

export function buildFcommerceQuoteMessage(params: {
  baseOrigin: string;
  product: Product;
  colorName: string;
  size: string;
  sku: string;
  availableStock: number;
  outletName: string;
}): { shareUrl: string; message: string } {
  const url = new URL(params.baseOrigin || 'https://alpona.bd');
  url.searchParams.set('product', params.product.slug);
  if (params.colorName) url.searchParams.set('color', params.colorName);
  if (params.size) url.searchParams.set('size', params.size);

  const effectivePoisha = params.product.discountPricePoisha ?? params.product.basePricePoisha;
  const priceLine =
    params.product.discountPricePoisha !== null
      ? `${formatBdt(effectivePoisha, 'en')} (Regular ${formatBdt(params.product.basePricePoisha, 'en')})`
      : formatBdt(effectivePoisha, 'en');

  const lines = [
    `*${params.product.nameEn}* (${params.product.brand})`,
    `Variant: ${params.colorName} · Size ${params.size} · SKU ${params.sku}`,
    `Fabric: ${params.product.fabric}`,
    `Price: ${priceLine}`,
    `Availability (${params.outletName}): ${params.availableStock} pcs ready`,
    `Order Link: ${url.toString()}`,
    `Delivery: Inside Dhaka ৳60 (24-48h) · bKash / SSLCommerz / COD`,
  ];

  return {
    shareUrl: url.toString(),
    message: lines.join('\n'),
  };
}
