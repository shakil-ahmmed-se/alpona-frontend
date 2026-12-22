/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Banknote, Check, Copy, Eye, Plus, Receipt, RotateCcw, Search, Truck, X } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { OrderTrackingBundle } from '../../services/repositories/interfaces';
import { OrderRefundSchema } from '../../shared/schemas/domain';
import {
  CourierPartner,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  type Order,
  type Outlet,
  type Refund,
  type Shipment,
} from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { toPoisha } from '../../shared/utils/money';
import { ROLE_LIMITS } from '../auth-rbac/permissions';
import { ORDER_FULFILLMENT_TRANSITIONS } from '../payments/stateMachine';
import { OrderInvoiceModal } from '../checkout/OrderInvoiceModal';
import { paginateItems } from './backofficePagination';

interface BackOfficeOrdersViewProps {
  orders: Order[];
  outlets: Outlet[];
  shipments: Shipment[];
  onRefresh: () => Promise<void>;
  onOpenNewOrder: () => void;
  onError: (msg: string) => void;
}

export function BackOfficeOrdersView({
  orders,
  outlets,
  shipments,
  onRefresh,
  onOpenNewOrder,
  onError,
}: BackOfficeOrdersViewProps) {
  const { session, handleApiError } = useAuth();
  const { locale, dict, formatPrice, formatCount } = useI18n();

  const canCreateSocial = useCan('order:create:social');
  const canUpdateStatus = useCan('order:update:status');
  const canCollectCod = useCan('payment:collect_cod');
  const canCancelPreShip = useCan('order:cancel:pre_ship');
  const canCancelPostShip = useCan('order:cancel:post_ship');
  const canBookCourier = useCan('courier:book');
  const canRefund = useCan('order:refund');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderFulfillmentStatus>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | OrderChannel>('all');
  const [page, setPage] = useState(1);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [courierPartner, setCourierPartner] = useState<CourierPartner>(CourierPartner.Pathao);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundBdtStr, setRefundBdtStr] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRestock, setRefundRestock] = useState(true);
  const [refundErr, setRefundErr] = useState<string | null>(null);
  const [issuedRefund, setIssuedRefund] = useState<Refund | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [invoiceBundle, setInvoiceBundle] = useState<{
    bundle: OrderTrackingBundle;
    format: 'a4' | 'thermal';
  } | null>(null);

  const outletNameById = useMemo(
    () => new Map(outlets.map((o) => [o.id, locale === 'bn' ? o.nameBn : o.nameEn])),
    [outlets, locale],
  );

  const shipmentByOrderId = useMemo(
    () => new Map(shipments.map((s) => [s.orderId, s])),
    [shipments],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.fulfillmentStatus !== statusFilter) return false;
      if (channelFilter !== 'all' && o.channel !== channelFilter) return false;
      if (q) {
        const hit =
          o.orderNumber.toLowerCase().includes(q) ||
          o.shippingAddress.recipientName.toLowerCase().includes(q) ||
          o.shippingAddress.phone.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, query, statusFilter, channelFilter]);

  const paginated = useMemo(() => paginateItems(filtered, page, 20), [filtered, page]);

  useEscapeKey(Boolean(selectedOrder) && !invoiceBundle, () => setSelectedOrder(null));

  if (!session) return null;

  const roleRefundCeiling = ROLE_LIMITS[session.user.role].maxRefundPoisha;

  const getPrimaryNextStatus = (current: OrderFulfillmentStatus): OrderFulfillmentStatus | null => {
    const options = ORDER_FULFILLMENT_TRANSITIONS[current] ?? [];
    return (
      options.find(
        (st) =>
          st !== OrderFulfillmentStatus.Cancelled &&
          st !== OrderFulfillmentStatus.Returned &&
          st !== OrderFulfillmentStatus.Refunded,
      ) ?? null
    );
  };

  function openOrderModal(order: Order) {
    setSelectedOrder(order);
    setRefundOpen(false);
    setRefundErr(null);
    setIssuedRefund(null);
    setRefundBdtStr(String(Math.round(order.grandTotalPoisha / 100)));
    setRefundReason('');
    setRefundRestock(true);
    setCopiedSummary(false);
  }

  async function handleTransition(order: Order, next: OrderFulfillmentStatus) {
    if (!session) return;
    setBusyOrderId(order.id);
    try {
      const updated = await repositories.orders.transitionStatus(session, order.id, next);
      if (selectedOrder?.id === order.id) setSelectedOrder(updated);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCollectCod(order: Order) {
    if (!session) return;
    setBusyOrderId(order.id);
    try {
      const updated = await repositories.orders.collectCodPayment(session, order.id);
      if (selectedOrder?.id === order.id) setSelectedOrder(updated);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleBookCourier(order: Order) {
    if (!session) return;
    setBusyOrderId(order.id);
    try {
      await repositories.orders.bookCourier(session, order.id, courierPartner);
      await onRefresh();
      const latest = await repositories.orders.getById(session, order.id);
      if (latest && selectedOrder?.id === order.id) setSelectedOrder(latest);
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleReconcileCod(order: Order) {
    if (!session) return;
    setBusyOrderId(order.id);
    try {
      const res = await repositories.orders.reconcileCourierCod(session, order.id);
      if (selectedOrder?.id === order.id) setSelectedOrder(res.order);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleSubmitRefund(e: FormEvent) {
    e.preventDefault();
    if (!session || !selectedOrder) return;
    setRefundErr(null);
    const amountPoisha = toPoisha(Number(refundBdtStr));
    const parsed = OrderRefundSchema.safeParse({
      amountPoisha,
      reason: refundReason,
      restock: refundRestock,
    });
    if (!parsed.success) {
      setRefundErr(parsed.error.issues[0]?.message ?? 'Invalid refund input');
      return;
    }

    setBusyOrderId(selectedOrder.id);
    try {
      const refund = await repositories.orders.issueRefund(
        session,
        selectedOrder.id,
        parsed.data.amountPoisha,
        parsed.data.reason,
        parsed.data.restock,
      );
      setIssuedRefund(refund);
      setRefundOpen(false);
      await onRefresh();
      const latest = await repositories.orders.getById(session, selectedOrder.id);
      if (latest) setSelectedOrder(latest);
    } catch (err) {
      setRefundErr(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCopySocialSummary(order: Order) {
    const shipment = shipmentByOrderId.get(order.id);
    const lines = [
      `Order ${order.orderNumber} (${order.fulfillmentStatus.toUpperCase()})`,
      `Customer: ${order.shippingAddress.recipientName} (${order.shippingAddress.phone})`,
      ...order.items.map(
        (i) => `- ${i.productName} (${i.colorName}/${i.size}) x${i.qty} = ${formatPrice(i.lineTotalPoisha)}`,
      ),
      `Total: ${formatPrice(order.grandTotalPoisha)} · ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})`,
      shipment?.consignmentId
        ? `Courier: ${shipment.courierPartner.toUpperCase()} · ${shipment.consignmentId}`
        : `Outlet: ${outletNameById.get(order.outletId) ?? order.outletId}`,
    ];
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
      } catch {
        // Ignore restricted clipboard permission in iframe
      }
    }
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  }

  async function handleOpenInvoice(order: Order, format: 'a4' | 'thermal') {
    if (!session) return;
    setBusyOrderId(order.id);
    try {
      const bundle = await repositories.orders.getOrderBundle(session, order.id);
      if (bundle) {
        setInvoiceBundle({ bundle, format });
      }
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyOrderId(null);
    }
  }

  const selectedShipment = selectedOrder ? shipmentByOrderId.get(selectedOrder.id) ?? null : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.ordersView.title}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            {formatCount(filtered.length)} orders in current filter
          </p>
        </div>

        {canCreateSocial && (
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

      <div className="bg-white border border-stone-200 rounded-xl p-4 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-6 relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={dict.backoffice.ordersView.searchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={dict.backoffice.ordersView.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by fulfillment status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | OrderFulfillmentStatus);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 capitalize"
          >
            <option value="all">{dict.backoffice.ordersView.allStatuses}</option>
            {Object.values(OrderFulfillmentStatus).map((st) => (
              <option key={st} value={st} className="capitalize">
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by channel"
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value as 'all' | OrderChannel);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 capitalize"
          >
            <option value="all">{dict.backoffice.ordersView.allChannels}</option>
            {Object.values(OrderChannel).map((ch) => (
              <option key={ch} value={ch} className="capitalize">
                {ch}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={dict.backoffice.ordersView.noOrders}
          body="Try clearing the search term or switching status/channel filters."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
                setChannelFilter('all');
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {dict.actions.resetFilters}
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Order</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Channel · Outlet</th>
                  <th className="py-3 px-4 font-medium">Payment</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Total</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {paginated.slice.map((order) => {
                  const nextStatus = getPrimaryNextStatus(order.fulfillmentStatus);
                  const isBusy = busyOrderId === order.id;
                  const ship = shipmentByOrderId.get(order.id);
                  return (
                    <tr key={order.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-stone-900 whitespace-nowrap">
                          {order.orderNumber}
                        </p>
                        <p className="text-[11px] text-stone-500 whitespace-nowrap">
                          {new Date(order.createdAt).toLocaleDateString('en-GB')}
                          {ship?.consignmentId ? ` · ${ship.consignmentId}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-stone-900">
                          {order.shippingAddress.recipientName}
                        </p>
                        <p className="font-mono text-[11px] text-stone-500">
                          {order.shippingAddress.phone}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="capitalize font-medium text-stone-800">
                          {order.channel}
                        </span>
                        <p className="text-[11px] text-stone-500">
                          {outletNameById.get(order.outletId) ?? order.outletId}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            order.paymentStatus === OrderPaymentStatus.Paid
                              ? 'text-teal-700'
                              : order.paymentStatus === OrderPaymentStatus.PaymentFailed ||
                                  order.paymentStatus === OrderPaymentStatus.Cancelled ||
                                  order.paymentStatus === OrderPaymentStatus.Refunded
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 capitalize font-medium text-stone-800">
                        {order.fulfillmentStatus}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-stone-900">
                        {formatPrice(order.grandTotalPoisha)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canUpdateStatus && nextStatus && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTransition(order, nextStatus)}
                              className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer disabled:opacity-50 capitalize whitespace-nowrap"
                            >
                              → {nextStatus}
                            </button>
                          )}
                          {canCollectCod &&
                            order.paymentStatus === OrderPaymentStatus.CodPending &&
                            order.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleCollectCod(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                <Banknote className="w-3 h-3 text-teal-700" />
                                {dict.backoffice.ordersView.collectCod}
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOpenInvoice(order, order.channel === OrderChannel.Pos ? 'thermal' : 'a4')}
                            aria-label={`Invoice for ${order.orderNumber}`}
                            className="p-1.5 text-stone-600 hover:text-stone-900 border border-stone-200 rounded-md hover:bg-stone-100 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openOrderModal(order)}
                            aria-label={`Inspect ${order.orderNumber}`}
                            className="p-1.5 text-stone-600 hover:text-stone-900 border border-stone-200 rounded-md hover:bg-stone-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {paginated.total > 0 && (
            <div className="px-4 py-3 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600 tabular-nums">
              <span>
                {formatCount(paginated.startIndex)}–{formatCount(paginated.endIndex)} /{' '}
                {formatCount(paginated.total)} ·{' '}
                {dict.storefront.pageOf
                  .replace('{page}', formatCount(paginated.page))
                  .replace('{total}', formatCount(paginated.totalPages))}
              </span>
              {paginated.totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={paginated.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 font-medium bg-white border border-stone-300 hover:border-stone-400 rounded-lg disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  >
                    {dict.storefront.prevPage}
                  </button>
                  <button
                    type="button"
                    disabled={paginated.page >= paginated.totalPages}
                    onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
                    className="px-3 py-1.5 font-medium bg-white border border-stone-300 hover:border-stone-400 rounded-lg disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  >
                    {dict.storefront.nextPage}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-detail-title"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-xl w-full p-6 space-y-5 shadow-xl my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-mono text-teal-700">{selectedOrder.orderNumber}</p>
                <h2 id="order-detail-title" className="text-base font-semibold text-stone-900">
                  {dict.backoffice.ordersView.orderDetails}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order details"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {issuedRefund && (
              <div className="text-xs bg-teal-50 border border-teal-200 rounded-lg p-3 text-teal-900">
                Credit Note <span className="font-mono font-semibold">{issuedRefund.creditNoteNumber}</span> issued for{' '}
                <span className="font-semibold">{formatPrice(issuedRefund.amountPoisha)}</span>.
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs bg-stone-50 border border-stone-200 rounded-lg p-3.5">
              <div className="space-y-1">
                <p className="font-semibold text-stone-900">
                  {selectedOrder.shippingAddress.recipientName}
                </p>
                <p className="font-mono text-stone-600">
                  {selectedOrder.shippingAddress.phone}
                </p>
                <p className="text-stone-600">
                  {selectedOrder.shippingAddress.streetLine},{' '}
                  {selectedOrder.shippingAddress.upazila},{' '}
                  {selectedOrder.shippingAddress.district}
                </p>
              </div>
              <div className="space-y-1 sm:text-right">
                <p className="capitalize font-medium text-stone-900">
                  {selectedOrder.channel} · {selectedOrder.deliveryMethod.replace('_', ' ')}
                </p>
                <p className="text-stone-600 capitalize">
                  Status: {selectedOrder.fulfillmentStatus}
                </p>
                <p className="font-medium text-stone-900">
                  {selectedOrder.paymentMethod.toUpperCase()} · {selectedOrder.paymentStatus}
                </p>
              </div>
            </div>

            <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg text-xs tabular-nums">
              {selectedOrder.items.map((item) => (
                <div key={item.id} className="p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-stone-900">{item.productName}</p>
                    <p className="text-stone-500">
                      {item.colorName} · {item.size} · {item.sku} × {formatCount(item.qty)}
                    </p>
                  </div>
                  <span className="font-semibold text-stone-900">
                    {formatPrice(item.lineTotalPoisha)}
                  </span>
                </div>
              ))}
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-teal-700" />
                  {dict.backoffice.ordersView.courierTitle}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySocialSummary(selectedOrder)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSummary ? 'Copied Summary' : dict.backoffice.ordersView.copySocialSummary}
                </button>
              </div>

              {selectedShipment ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div>
                    <p className="font-mono font-semibold text-stone-900">
                      {selectedShipment.courierPartner.toUpperCase()} · {selectedShipment.consignmentId}
                    </p>
                    <p className="text-stone-600">
                      {selectedShipment.trackingStatus}
                      {selectedShipment.codAmountPoisha > 0
                        ? ` · COD ${formatPrice(selectedShipment.codAmountPoisha)} (${selectedShipment.codReconciled ? 'Reconciled' : 'Pending'})`
                        : ''}
                    </p>
                  </div>
                  {canCollectCod &&
                    selectedShipment.codAmountPoisha > 0 &&
                    !selectedShipment.codReconciled && (
                      <button
                        type="button"
                        disabled={busyOrderId === selectedOrder.id}
                        onClick={() => void handleReconcileCod(selectedOrder)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {dict.backoffice.ordersView.reconcileCod}
                      </button>
                    )}
                </div>
              ) : selectedOrder.fulfillmentStatus === OrderFulfillmentStatus.Cancelled ? (
                <p className="text-stone-500">
                  Courier dispatch is unavailable for cancelled orders.
                </p>
              ) : (
                canBookCourier && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      aria-label="Select courier partner"
                      value={courierPartner}
                      onChange={(e) => setCourierPartner(e.target.value as CourierPartner)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                    >
                      <option value={CourierPartner.Pathao}>Pathao Courier</option>
                      <option value={CourierPartner.Steadfast}>Steadfast Courier</option>
                      <option value={CourierPartner.Redx}>REDX Logistics</option>
                      <option value={CourierPartner.SelfPickup}>Outlet Self Pickup</option>
                    </select>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleBookCourier(selectedOrder)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {dict.backoffice.ordersView.bookCourier}
                    </button>
                  </div>
                )
              )}
            </div>

            {refundOpen && (
              <form
                onSubmit={handleSubmitRefund}
                className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-stone-900">
                    {dict.backoffice.ordersView.refundTitle}
                  </p>
                  {roleRefundCeiling !== null && (
                    <span className="text-stone-500 tabular-nums">
                      Role ceiling: {formatPrice(roleRefundCeiling)}
                    </span>
                  )}
                </div>

                {refundErr && (
                  <p role="alert" className="text-rose-700 bg-rose-50 border border-rose-200 rounded p-2">
                    {refundErr}
                  </p>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ref-bdt" className="block font-medium text-stone-700 mb-1">
                      {dict.backoffice.ordersView.refundAmount}
                    </label>
                    <input
                      id="ref-bdt"
                      type="number"
                      value={refundBdtStr}
                      onChange={(e) => setRefundBdtStr(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="ref-reason" className="block font-medium text-stone-700 mb-1">
                      {dict.backoffice.ordersView.refundReason}
                    </label>
                    <input
                      id="ref-reason"
                      type="text"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Size exchange return"
                      className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded-lg"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={refundRestock}
                    onChange={(e) => setRefundRestock(e.target.checked)}
                  />
                  <span>{dict.backoffice.ordersView.refundRestock}</span>
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRefundOpen(false)}
                    className="px-3 py-1.5 font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyOrderId === selectedOrder.id}
                    className="px-3 py-1.5 font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                  >
                    {dict.backoffice.ordersView.confirmRefund}
                  </button>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenInvoice(selectedOrder, 'a4')}
                  className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
                >
                  {dict.backoffice.invoiceFormat.a4}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenInvoice(selectedOrder, 'thermal')}
                  className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
                >
                  {dict.backoffice.invoiceFormat.thermal}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canRefund &&
                  selectedOrder.paymentStatus === OrderPaymentStatus.Paid &&
                  selectedOrder.fulfillmentStatus !== OrderFulfillmentStatus.Refunded && (
                    <button
                      type="button"
                      onClick={() => setRefundOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {dict.backoffice.ordersView.issueRefund}
                    </button>
                  )}

                {ORDER_FULFILLMENT_TRANSITIONS[selectedOrder.fulfillmentStatus]?.includes(
                  OrderFulfillmentStatus.Cancelled,
                ) &&
                  (selectedOrder.fulfillmentStatus === OrderFulfillmentStatus.Shipped ||
                  selectedOrder.fulfillmentStatus === OrderFulfillmentStatus.Delivered
                    ? canCancelPostShip
                    : canCancelPreShip) && (
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() =>
                        void handleTransition(selectedOrder, OrderFulfillmentStatus.Cancelled)
                      }
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg cursor-pointer"
                    >
                      {dict.backoffice.ordersView.cancelOrder}
                    </button>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}

      {invoiceBundle && (
        <OrderInvoiceModal
          open={true}
          onClose={() => setInvoiceBundle(null)}
          order={invoiceBundle.bundle.order}
          outlet={invoiceBundle.bundle.outlet}
          invoice={invoiceBundle.bundle.invoice}
          attempts={invoiceBundle.bundle.attempts}
          initialFormat={invoiceBundle.format}
        />
      )}
    </div>
  );
}
