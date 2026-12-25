/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  FileText,
  Package,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { mockDbStore } from '../../services/mockDb';
import { repositories } from '../../services/repositories';
import type { OrderTrackingBundle } from '../../services/repositories/interfaces';
import {
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentProviderCode,
  Role,
  type Order,
  type PaymentAttempt,
} from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
import {
  canCustomerCancelOrder,
  CANCEL_REASONS,
  clearGuestOrderHistory,
  loadGuestOrderHistory,
  mergeOrderHistory,
  normalizeBdPhone,
  saveGuestOrderEntry,
  type RecentOrderHistoryItem,
} from './checkoutHelpers';
import { OrderInvoiceModal } from './OrderInvoiceModal';
import { PaymentGatewaySimulator } from './PaymentGatewaySimulator';

interface OrderTrackingViewProps {
  initialOrderNumber?: string | null;
  initialPhone?: string | null;
}

const TIMELINE_STEPS: ReadonlyArray<{
  status: OrderFulfillmentStatus;
  labelEn: string;
  labelBn: string;
}> = [
  { status: OrderFulfillmentStatus.Pending, labelEn: 'Pending', labelBn: 'অপেক্ষমান' },
  { status: OrderFulfillmentStatus.Confirmed, labelEn: 'Confirmed', labelBn: 'নিশ্চিত' },
  { status: OrderFulfillmentStatus.Packed, labelEn: 'Packed', labelBn: 'প্যাকড' },
  { status: OrderFulfillmentStatus.Shipped, labelEn: 'Shipped', labelBn: 'প্রেরিত' },
  { status: OrderFulfillmentStatus.Delivered, labelEn: 'Delivered', labelBn: 'ডেলিভার্ড' },
];

export function OrderTrackingView({
  initialOrderNumber = null,
  initialPhone = null,
}: OrderTrackingViewProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { session } = useAuth();
  const { addManyItems } = useCart();

  // The "load sample" shortcut only makes sense with the mock dataset; API
  // orders are seeded through SQL and do not share the mock IDs.
  const sampleSeedOrder =
    repositories.dataSource === 'mock' ? mockDbStore.getDb().orders[0] : undefined;
  const [orderNumberInput, setOrderNumberInput] = useState(initialOrderNumber ?? '');
  const [phoneInput, setPhoneInput] = useState(initialPhone ?? '');
  const [bundle, setBundle] = useState<OrderTrackingBundle | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [accountOrders, setAccountOrders] = useState<Order[]>([]);
  const [guestHistory, setGuestHistory] = useState<RecentOrderHistoryItem[]>(() =>
    loadGuestOrderHistory(),
  );
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [copiedConsignment, setCopiedConsignment] = useState(false);
  const [retryGateway, setRetryGateway] = useState<{
    order: Order;
    attempt: PaymentAttempt;
  } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const [cancelPanelOpen, setCancelPanelOpen] = useState(false);
  const [cancelReasonId, setCancelReasonId] = useState<string>(CANCEL_REASONS[0].id);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  const performLookup = useCallback(async (num: string, ph: string) => {
    const cleanNum = num.trim();
    const cleanPhone = normalizeBdPhone(ph);
    if (!cleanNum || !cleanPhone) return;
    setLoading(true);
    setSearched(true);
    setCancelPanelOpen(false);
    setCancelError(null);
    setCancelNotice(null);
    try {
      const res = await repositories.orders.trackByOrderNumber(cleanNum, cleanPhone);
      setBundle(res);
      if (res) {
        const updated = saveGuestOrderEntry(res.order);
        setGuestHistory(updated);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrderNumber && initialPhone) {
      setOrderNumberInput(initialOrderNumber);
      setPhoneInput(initialPhone);
      void performLookup(initialOrderNumber, initialPhone);
    }
  }, [initialOrderNumber, initialPhone, performLookup]);

  useEffect(() => {
    if (!session || session.user.role !== Role.Customer) {
      setAccountOrders([]);
      return;
    }
    void repositories.orders
      .list(session)
      .then((rows) => setAccountOrders(rows))
      .catch(() => setAccountOrders([]));
  }, [session]);

  const combinedHistory = useMemo(
    () => mergeOrderHistory(accountOrders, guestHistory, 6),
    [accountOrders, guestHistory],
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeBdPhone(phoneInput);
    if (normalized !== phoneInput) {
      setPhoneInput(normalized);
    }
    void performLookup(orderNumberInput, normalized);
  };

  const handleConfirmCancel = async () => {
    if (!bundle) return;
    const reasonObj = CANCEL_REASONS.find((r) => r.id === cancelReasonId) ?? CANCEL_REASONS[0];
    const reasonText = locale === 'bn' ? reasonObj.labelBn : reasonObj.labelEn;
    setCancelBusy(true);
    setCancelError(null);
    try {
      const updatedBundle = await repositories.orders.cancelCustomerOrder(
        bundle.order.orderNumber,
        bundle.order.shippingAddress.phone,
        reasonText,
      );
      setBundle(updatedBundle);
      setGuestHistory(saveGuestOrderEntry(updatedBundle.order));
      setCancelPanelOpen(false);
      setCancelNotice(dict.tracking.cancelledBanner);
      if (session && session.user.role === Role.Customer) {
        void repositories.orders
          .list(session)
          .then((rows) => setAccountOrders(rows))
          .catch(() => {});
      }
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setCancelBusy(false);
    }
  };

  const currentStepIdx = bundle
    ? TIMELINE_STEPS.findIndex((s) => s.status === bundle.order.fulfillmentStatus)
    : -1;

  const canCancel = bundle ? canCustomerCancelOrder(bundle.order.fulfillmentStatus) : false;

  return (
    <div className="space-y-8">
      <div className="space-y-1 border-b border-stone-200 pb-4">
        <h1 className="text-2xl font-semibold text-stone-900">{dict.tracking.title}</h1>
        <p className="text-sm text-stone-600">{dict.tracking.subtitle}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-stone-200 rounded-xl p-5 space-y-3"
      >
        <div className="grid gap-4 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5 space-y-1">
            <label htmlFor="track-order-num" className="block text-xs font-medium text-stone-700">
              {dict.tracking.orderNumberLabel}
            </label>
            <input
              id="track-order-num"
              type="text"
              value={orderNumberInput}
              onChange={(e) => setOrderNumberInput(e.target.value)}
              placeholder="ALP-2026-1001"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div className="sm:col-span-4 space-y-1">
            <label htmlFor="track-phone" className="block text-xs font-medium text-stone-700">
              {dict.tracking.phoneLabel}
            </label>
            <input
              id="track-phone"
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="01711998877"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {dict.tracking.lookupButton}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-stone-500">
          <span>{dict.checkout.phoneHint}</span>
          {sampleSeedOrder && (
            <button
              type="button"
              onClick={() => {
                setOrderNumberInput(sampleSeedOrder.orderNumber);
                setPhoneInput(sampleSeedOrder.shippingAddress.phone);
                void performLookup(
                  sampleSeedOrder.orderNumber,
                  sampleSeedOrder.shippingAddress.phone,
                );
              }}
              className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
            >
              {dict.tracking.loadSample} ({sampleSeedOrder.orderNumber})
            </button>
          )}
        </div>
      </form>

      {searched && !loading && !bundle && (
        <EmptyState title={dict.tracking.notFound} body="ALP-2026-XXXX + 017XXXXXXXX" />
      )}

      {bundle && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-6">
            {cancelNotice && (
              <div
                role="status"
                className="bg-stone-100 border border-stone-300 rounded-lg px-4 py-3 text-xs font-medium text-stone-800 flex items-center gap-2"
              >
                <XCircle className="w-4 h-4 text-stone-600 shrink-0" />
                <span>{cancelNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <div className="space-y-1">
                <p className="text-xs font-mono text-teal-700">
                  {bundle.order.orderNumber} ·{' '}
                  {locale === 'bn' ? bundle.outlet.nameBn : bundle.outlet.nameEn}
                </p>
                <h2 className="text-lg font-semibold text-stone-900">
                  {bundle.order.shippingAddress.recipientName} ·{' '}
                  <span className="font-mono text-sm font-normal text-stone-600">
                    {bundle.order.shippingAddress.phone}
                  </span>
                </h2>
                <p className="text-xs text-stone-500">
                  {bundle.order.paymentMethod.toUpperCase()} · {bundle.order.paymentStatus} ·{' '}
                  <span className="font-semibold text-stone-900 tabular-nums">
                    {formatPrice(bundle.order.grandTotalPoisha)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canCancel && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelPanelOpen((open) => !open);
                      setCancelError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-300 hover:bg-rose-50 rounded-lg cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    {dict.tracking.cancelOrder}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    addManyItems(
                      bundle.order.items.map((item) => ({ variantSku: item.sku, qty: item.qty })),
                      { openDrawer: true },
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-teal-700 hover:text-teal-700 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {dict.actions.buyAgain}
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  {dict.actions.viewInvoice}
                </button>
              </div>
            </div>

            {cancelPanelOpen && canCancel && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-sm">{dict.tracking.cancelTitle}</p>
                    <p className="text-rose-800 mt-0.5">{dict.tracking.cancelBody}</p>
                  </div>
                </div>

                <div className="space-y-1 max-w-sm">
                  <label
                    htmlFor="cancel-reason-select"
                    className="block text-xs font-medium text-rose-900"
                  >
                    {dict.tracking.cancelReasonLabel}
                  </label>
                  <select
                    id="cancel-reason-select"
                    value={cancelReasonId}
                    onChange={(e) => setCancelReasonId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-600"
                  >
                    {CANCEL_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {locale === 'bn' ? r.labelBn : r.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                {cancelError && <p className="text-xs font-medium text-rose-700">{cancelError}</p>}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void handleConfirmCancel()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {cancelBusy ? '...' : dict.tracking.confirmCancel}
                  </button>
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => setCancelPanelOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
                  >
                    {dict.tracking.keepOrder}
                  </button>
                </div>
              </div>
            )}

            {bundle.order.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled &&
              bundle.order.paymentMethod !== PaymentProviderCode.Cod &&
              (bundle.order.paymentStatus === OrderPaymentStatus.PaymentFailed ||
                bundle.order.paymentStatus === OrderPaymentStatus.PendingPayment) && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-900">
                    <CreditCard className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        {locale === 'bn'
                          ? 'অনলাইন পেমেন্ট এখনো সম্পন্ন হয়নি'
                          : 'Online Payment Pending or Failed'}
                      </p>
                      <p className="text-amber-800">
                        {locale === 'bn'
                          ? 'অর্ডারটি সক্রিয় রাখতে পুনরায় পেমেন্ট করুন অথবা ক্যাশ অন ডেলিভারিতে পরিবর্তন করুন।'
                          : 'Retry your digital payment or switch this order to Cash on Delivery.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={recoveryBusy}
                      onClick={async () => {
                        setRecoveryBusy(true);
                        try {
                          const res = await repositories.orders.retryPayment(bundle.order.id);
                          if (res.attempt) {
                            setRetryGateway({ order: res.order, attempt: res.attempt });
                          }
                        } finally {
                          setRecoveryBusy(false);
                        }
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      {dict.actions.retryPayment}
                    </button>
                    <button
                      type="button"
                      disabled={recoveryBusy}
                      onClick={async () => {
                        setRecoveryBusy(true);
                        try {
                          await repositories.orders.retryPayment(
                            bundle.order.id,
                            PaymentProviderCode.Cod,
                          );
                          await performLookup(
                            bundle.order.orderNumber,
                            bundle.order.shippingAddress.phone,
                          );
                        } finally {
                          setRecoveryBusy(false);
                        }
                      }}
                      className="px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
                    >
                      {dict.actions.switchToCod}
                    </button>
                  </div>
                </div>
              )}

            {retryGateway && (
              <PaymentGatewaySimulator
                order={retryGateway.order}
                attempt={retryGateway.attempt}
                onPaymentSucceeded={() => {
                  setRetryGateway(null);
                  void performLookup(
                    bundle.order.orderNumber,
                    bundle.order.shippingAddress.phone,
                  );
                }}
                onSwitchedToCod={() => {
                  setRetryGateway(null);
                  void performLookup(
                    bundle.order.orderNumber,
                    bundle.order.shippingAddress.phone,
                  );
                }}
              />
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-stone-900 uppercase tracking-wide">
                {dict.tracking.timelineTitle}
              </h3>

              {currentStepIdx === -1 ? (
                <div className="bg-stone-100 border border-stone-300 rounded-lg px-4 py-3 text-xs font-semibold text-stone-800 flex items-center gap-2 uppercase">
                  <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>Status: {bundle.order.fulfillmentStatus}</span>
                </div>
              ) : (
                <>
                  <div className="hidden sm:grid sm:grid-cols-5 gap-2">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const completed = idx <= currentStepIdx;
                      return (
                        <div key={step.status} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full ${
                              completed ? 'bg-teal-700' : 'bg-stone-200'
                            }`}
                          />
                          <div className="flex items-center gap-1 text-[11px]">
                            {completed && <Check className="w-3 h-3 text-teal-700 shrink-0" />}
                            <span
                              className={
                                completed ? 'font-semibold text-stone-900' : 'text-stone-400'
                              }
                            >
                              {locale === 'bn' ? step.labelBn : step.labelEn}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <ol className="sm:hidden space-y-2 border-l-2 border-stone-200 pl-4">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const completed = idx <= currentStepIdx;
                      return (
                        <li key={step.status} className="relative flex items-center gap-2 text-xs">
                          <span
                            className={`w-2.5 h-2.5 rounded-full -ml-[21px] border-2 border-white ${
                              completed ? 'bg-teal-700' : 'bg-stone-300'
                            }`}
                          />
                          <span
                            className={
                              completed ? 'font-semibold text-stone-900' : 'text-stone-400'
                            }
                          >
                            {locale === 'bn' ? step.labelBn : step.labelEn}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}

              {!canCancel &&
                bundle.order.fulfillmentStatus !== OrderFulfillmentStatus.Cancelled && (
                  <p className="text-[11px] text-stone-500">{dict.tracking.cannotCancelNote}</p>
                )}
            </div>

            <div className="grid gap-6 md:grid-cols-2 border-t border-stone-200 pt-5">
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-teal-700" />
                  Items ({formatCount(bundle.order.items.length)})
                </h3>
                <ul className="divide-y divide-stone-100 text-xs">
                  {bundle.order.items.map((item) => (
                    <li key={item.id} className="py-2 flex justify-between gap-3">
                      <div>
                        <p className="font-medium text-stone-900">{item.productName}</p>
                        <p className="text-[11px] text-stone-500">
                          {item.colorName} · {item.size} · ×{formatCount(item.qty)}
                        </p>
                      </div>
                      <span className="font-semibold tabular-nums text-stone-900">
                        {formatPrice(item.lineTotalPoisha)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-teal-700" />
                    {dict.tracking.shipmentTitle}
                  </h3>
                  {bundle.shipment ? (
                    <div className="text-xs bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1.5">
                      <p className="font-semibold text-stone-900 uppercase">
                        {bundle.shipment.courierPartner} · {bundle.shipment.trackingStatus}
                      </p>
                      {bundle.shipment.consignmentId && (
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-stone-600 truncate">
                            Consignment: {bundle.shipment.consignmentId}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              if (navigator.clipboard?.writeText && bundle.shipment?.consignmentId) {
                                void navigator.clipboard
                                  .writeText(bundle.shipment.consignmentId)
                                  .catch(() => {});
                              }
                              setCopiedConsignment(true);
                              setTimeout(() => setCopiedConsignment(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 shrink-0 cursor-pointer"
                          >
                            {copiedConsignment ? (
                              <>
                                <Check className="w-3 h-3" />
                                {dict.actions.consignmentCopied}
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                {dict.actions.copyConsignment}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      <p className="text-stone-500">
                        {bundle.order.shippingAddress.streetLine},{' '}
                        {bundle.order.shippingAddress.upazila},{' '}
                        {bundle.order.shippingAddress.district}
                      </p>
                    </div>
                  ) : (
                    <div className="text-xs bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                      <p className="text-stone-700 font-medium">
                        {bundle.order.deliveryMethod === 'outlet_pickup'
                          ? `Outlet Pickup · ${locale === 'bn' ? bundle.outlet.nameBn : bundle.outlet.nameEn}`
                          : 'Courier consignment will be assigned once packed.'}
                      </p>
                      <p className="text-stone-500">
                        {bundle.order.shippingAddress.streetLine},{' '}
                        {bundle.order.shippingAddress.upazila},{' '}
                        {bundle.order.shippingAddress.district}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-stone-900">
                    {dict.tracking.paymentAttemptsTitle}
                  </h3>
                  {bundle.attempts.length === 0 ? (
                    <p className="text-xs text-stone-500">
                      {bundle.order.paymentMethod.toUpperCase()} · {bundle.order.paymentStatus}
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {bundle.attempts.map((att) => (
                        <li
                          key={att.id}
                          className="bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-medium text-stone-900">
                              {att.provider.toUpperCase()} · {att.attemptStatus}
                            </p>
                            {att.trxId && (
                              <p className="font-mono text-[11px] text-teal-700">{att.trxId}</p>
                            )}
                            {att.failureReason && (
                              <p className="text-[11px] text-rose-700">{att.failureReason}</p>
                            )}
                          </div>
                          <span className="font-semibold tabular-nums text-stone-900">
                            {formatPrice(att.amountPoisha)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>

          <OrderInvoiceModal
            open={invoiceOpen}
            onClose={() => setInvoiceOpen(false)}
            order={bundle.order}
            outlet={bundle.outlet}
            invoice={bundle.invoice}
            attempts={bundle.attempts}
          />
        </div>
      )}

      {combinedHistory.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-stone-900">
              {dict.tracking.yourRecentOrders}
            </h2>
            {guestHistory.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearGuestOrderHistory();
                  setGuestHistory([]);
                }}
                className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {dict.tracking.clearHistory}
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {combinedHistory.map((ord) => (
              <button
                key={ord.orderNumber}
                type="button"
                onClick={() => {
                  setOrderNumberInput(ord.orderNumber);
                  setPhoneInput(ord.phone);
                  void performLookup(ord.orderNumber, ord.phone);
                }}
                className="bg-white border border-stone-200 rounded-xl p-4 text-left hover:border-teal-700 transition-colors cursor-pointer space-y-1"
              >
                <p className="text-xs font-mono text-teal-700">{ord.orderNumber}</p>
                <p className="text-sm font-semibold text-stone-900 tabular-nums">
                  {formatPrice(ord.grandTotalPoisha)}
                </p>
                <p className="text-xs text-stone-500">
                  {ord.paymentMethod.toUpperCase()} · {ord.fulfillmentStatus} · {ord.paymentStatus}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
