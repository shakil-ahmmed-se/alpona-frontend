/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { Banknote, Download } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import {
  OrderPaymentStatus,
  type Category,
  type Order,
  type Outlet,
  type Product,
  type Shipment,
  type Variant,
} from '../../shared/types/domain';
import { buildDetailedReport, formatReportCsv } from './reportsAndFcommerce';

interface BackOfficeReportsViewProps {
  orders: Order[];
  products: Product[];
  variants: Variant[];
  categories: Category[];
  outlets: Outlet[];
  shipments: Shipment[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeReportsView({
  orders,
  products,
  variants,
  categories,
  outlets,
  shipments,
  onRefresh,
  onError,
}: BackOfficeReportsViewProps) {
  const { session, handleApiError } = useAuth();
  const { dict, formatPrice, formatCount } = useI18n();
  const canCollectCod = useCan('payment:collect_cod');

  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const report = useMemo(
    () =>
      buildDetailedReport({
        orders,
        products,
        variants,
        categories,
        outlets,
        shipments,
        rangeDays,
      }),
    [orders, products, variants, categories, outlets, shipments, rangeDays],
  );

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const pendingCodShipments = useMemo(
    () => shipments.filter((s) => s.codAmountPoisha > 0 && !s.codReconciled).slice(0, 20),
    [shipments],
  );

  if (!session) return null;

  function handleExportCsv() {
    const csv = formatReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alpona-report-${rangeDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleReconcile(orderId: string) {
    if (!session) return;
    setBusyOrderId(orderId);
    try {
      await repositories.orders.reconcileCourierCod(session, orderId);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.reportsView.title}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {formatCount(report.totalOrders)} orders analyzed across {formatCount(rangeDays)} days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-stone-100 rounded-lg">
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  rangeDays === days
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {days}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {dict.backoffice.reportsView.exportCsv}
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-stone-500">Paid Revenue</p>
          <p className="text-xl font-semibold text-stone-900 tabular-nums">
            {formatPrice(report.paidRevenuePoisha)}
          </p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-stone-500">Est. Gross Margin</p>
          <p className="text-xl font-semibold text-teal-700 tabular-nums">
            {formatPrice(report.grossMarginPoisha)}
          </p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-stone-500">COD Receivable</p>
          <p className="text-xl font-semibold text-amber-700 tabular-nums">
            {formatPrice(report.codPendingPoisha)}
          </p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-stone-500">Refunded Value</p>
          <p className="text-xl font-semibold text-rose-700 tabular-nums">
            {formatPrice(report.refundedTotalPoisha)}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden min-w-0">
          <div className="px-5 py-3.5 border-b border-stone-200">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.reportsView.outletBreakdown}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Outlet</th>
                  <th className="py-2.5 px-4 text-right font-medium">Orders</th>
                  <th className="py-2.5 px-4 text-right font-medium">Paid</th>
                  <th className="py-2.5 px-4 text-right font-medium">COD Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.outletRows.map((row) => (
                  <tr key={row.outletId}>
                    <td className="py-2.5 px-4 font-medium text-stone-900">{row.outletName}</td>
                    <td className="py-2.5 px-4 text-right text-stone-700">
                      {formatCount(row.orderCount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-stone-900">
                      {formatPrice(row.paidRevenuePoisha)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-amber-700">
                      {formatPrice(row.codPendingPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden min-w-0">
          <div className="px-5 py-3.5 border-b border-stone-200">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.reportsView.categoryBreakdown}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 text-right font-medium">Units</th>
                  <th className="py-2.5 px-4 text-right font-medium">Gross Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.categoryRows.map((row) => (
                  <tr key={row.categoryId}>
                    <td className="py-2.5 px-4 font-medium text-stone-900">{row.categoryName}</td>
                    <td className="py-2.5 px-4 text-right text-stone-700">
                      {formatCount(row.unitsSold)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-stone-900">
                      {formatPrice(row.grossRevenuePoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden min-w-0">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">
            {dict.backoffice.reportsView.courierCodQueue}
          </h2>
          <span className="text-xs text-stone-500 tabular-nums">
            {formatCount(pendingCodShipments.length)} unsettled COD consignments
          </span>
        </div>
        {pendingCodShipments.length === 0 ? (
          <p className="p-5 text-xs text-stone-500">All courier COD consignments are reconciled.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Consignment</th>
                  <th className="py-2.5 px-4 font-medium">Order</th>
                  <th className="py-2.5 px-4 font-medium">Partner</th>
                  <th className="py-2.5 px-4 text-right font-medium">COD Amount</th>
                  {canCollectCod && <th className="py-2.5 px-4 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {pendingCodShipments.map((s) => {
                  const ord = orderById.get(s.orderId);
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 font-mono text-stone-900">
                        {s.consignmentId ?? s.id}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-stone-700">
                        {ord?.orderNumber ?? s.orderId}
                      </td>
                      <td className="py-2.5 px-4 uppercase font-medium text-stone-700">
                        {s.courierPartner}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-stone-900">
                        {formatPrice(s.codAmountPoisha)}
                      </td>
                      {canCollectCod && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={
                              busyOrderId === s.orderId ||
                              ord?.paymentStatus === OrderPaymentStatus.Cancelled
                            }
                            onClick={() => void handleReconcile(s.orderId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Banknote className="w-3 h-3" />
                            {dict.backoffice.ordersView.reconcileCod}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden min-w-0">
        <div className="px-5 py-3.5 border-b border-stone-200">
          <h2 className="text-sm font-semibold text-stone-900">
            {dict.backoffice.reportsView.skuPerformance}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">SKU</th>
                <th className="py-2.5 px-4 font-medium">Product · Variant</th>
                <th className="py-2.5 px-4 text-right font-medium">Units Sold</th>
                <th className="py-2.5 px-4 text-right font-medium">Revenue</th>
                <th className="py-2.5 px-4 text-right font-medium">Est. Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {report.topSkus.map((row) => (
                <tr key={row.sku}>
                  <td className="py-2.5 px-4 font-mono text-stone-900">{row.sku}</td>
                  <td className="py-2.5 px-4">
                    <span className="font-medium text-stone-900">{row.productName}</span>{' '}
                    <span className="text-stone-500">· {row.variantLabel}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right text-stone-700">
                    {formatCount(row.unitsSold)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-stone-900">
                    {formatPrice(row.revenuePoisha)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-medium text-teal-700">
                    {formatPrice(row.estimatedMarginPoisha)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
