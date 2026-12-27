/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  MapPin,
  ShieldCheck,
  Tag,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { BD_DIVISIONS } from '../../mocks/data/bdLocations';
import { mockDbStore } from '../../services/mockDb';
import { repositories } from '../../services/repositories';
import { CheckoutInputSchema } from '../../shared/schemas/domain';
import type { OrderTrackingBundle } from '../../services/repositories/interfaces';
import {
  DeliveryMethod,
  OrderChannel,
  PaymentProviderCode,
  Role,
  type CustomerAddress,
  type Order,
  type Outlet,
  type PaymentAttempt,
} from '../../shared/types/domain';
import { EmptyState, ProductImageFrame } from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
import { useToast } from '../../shared/ui/ToastProvider';
import {
  getPaymentChannelOption,
  normalizeBdPhone,
  PAYMENT_CHANNELS,
  saveGuestOrderEntry,
  type PaymentChannelId,
} from './checkoutHelpers';
import { OrderInvoiceModal } from './OrderInvoiceModal';
import { PaymentGatewaySimulator } from './PaymentGatewaySimulator';

interface CheckoutViewProps {
  onBackToShop: () => void;
  onTrackOrder: (orderNumber: string, phone: string) => void;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (
      Number(c) ^
      (Math.floor(Math.random() * 256) & (15 >> (Number(c) / 4)))
    ).toString(16),
  );
}

export function CheckoutView({ onBackToShop, onTrackOrder }: CheckoutViewProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { toast } = useToast();
  const { session } = useAuth();
  const {
    items,
    couponCode,
    deliveryZoneId,
    pickupOutletId,
    validation,
    outlets,
    applyCoupon,
    setDeliveryZoneId,
    setPickupOutletId,
    clearCart,
  } = useCart();

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>(
    deliveryZoneId === 'zone-pickup' ? DeliveryMethod.OutletPickup : DeliveryMethod.HomeDelivery,
  );
  const [selectedOutletId, setSelectedOutletId] = useState<string>(
    pickupOutletId || outlets[0]?.id || '',
  );
  // SSLCommerz is the configured real gateway in API mode. Keep it as the
  // default so customers are never sent to the local bKash simulator by
  // accident. bKash requires a separate tokenized-gateway integration.
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannelId>('card');
  const selectedChannelOption = getPaymentChannelOption(paymentChannel);
  const paymentMethod: PaymentProviderCode = selectedChannelOption.providerCode;

  // Keep the selected outlet valid once the live outlet list arrives.
  useEffect(() => {
    if (outlets.length === 0) return;
    if (!selectedOutletId || !outlets.some((o) => o.id === selectedOutletId)) {
      setSelectedOutletId(
        outlets.find((o) => o.id === pickupOutletId)?.id ?? outlets[0].id,
      );
    }
  }, [outlets, selectedOutletId, pickupOutletId]);

  useEffect(() => {
    if (selectedOutletId && selectedOutletId !== pickupOutletId) {
      setPickupOutletId(selectedOutletId);
    }
  }, [selectedOutletId, pickupOutletId, setPickupOutletId]);

  const defaultCustomer = useMemo(() => {
    if (!session || session.user.role !== Role.Customer) return null;
    // In API mode only the session user is available here; saved addresses
    // come from the mock store in mock mode.
    if (repositories.dataSource === 'api') {
      return {
        user: session.user,
        cust: null,
        addr: null as CustomerAddress | null,
        savedAddresses: [] as CustomerAddress[],
      };
    }
    const db = mockDbStore.getDb();
    const cust = db.customers.find((c) => c.userId === session.user.id);
    const savedAddresses = cust
      ? db.addresses.filter((a) => a.customerId === cust.id)
      : [];
    const addr = savedAddresses[0] ?? null;
    return { user: session.user, cust, addr, savedAddresses };
  }, [session]);

  const [recipientName, setRecipientName] = useState(defaultCustomer?.user.name ?? '');
  const [phone, setPhone] = useState(defaultCustomer?.user.phone ?? '');
  const [email, setEmail] = useState(defaultCustomer?.user.email ?? '');
  const [division, setDivision] = useState(defaultCustomer?.addr?.division ?? 'Dhaka');
  const [district, setDistrict] = useState(defaultCustomer?.addr?.district ?? 'Dhaka');
  const [upazila, setUpazila] = useState(defaultCustomer?.addr?.upazila ?? 'Dhanmondi');
  const [streetLine, setStreetLine] = useState(defaultCustomer?.addr?.streetLine ?? '');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [couponInput, setCouponInput] = useState(couponCode ?? '');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const idempotencyKeyRef = useRef<string>(makeUuid());

  const [gatewayState, setGatewayState] = useState<{
    order: Order;
    attempt: PaymentAttempt;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    order: Order;
    attempt: PaymentAttempt | null;
  } | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [confirmedBundle, setConfirmedBundle] = useState<OrderTrackingBundle | null>(null);
  const [gatewayResult, setGatewayResult] = useState<'fail' | 'cancel' | 'pending' | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const orderId = params.get('orderId');
    const resultToken = params.get('resultToken');
    if (!payment) return;

    if (payment === 'fail' || payment === 'cancel' || payment === 'pending') {
      setGatewayResult(payment);
      toast(payment === 'fail' ? 'Payment failed' : payment === 'cancel' ? 'Payment cancelled' : 'Payment is pending confirmation', payment === 'pending' ? 'info' : 'error');
      return;
    }

    if (payment === 'success' && resultToken) {
      let alive = true;
      // Gateway callbacks do not carry the customer JWT. Use the narrowly
      // scoped endpoint that only returns already-paid orders, even when a
      // stale/different customer session exists in the browser.
      const loadOrder = fetch(
        `${
          (typeof import.meta !== 'undefined' &&
            (import.meta as unknown as { env?: Record<string, string> }).env
              ?.VITE_API_BASE_URL) ||
          '/api/v1'
        }/orders/payment-result?token=${encodeURIComponent(resultToken)}`,
      ).then((r) => (r.ok ? (r.json() as Promise<Order>) : null));

      void loadOrder
        .then((order) => {
          if (!alive || !order) return;
          saveGuestOrderEntry(order);
          clearCart();
          setConfirmedOrder({ order, attempt: null });
        })
        .catch(() => {
          if (!alive) return;
          setSubmitError('Payment succeeded, but we could not load your order details. Please check Track Order.');
        });
      return () => {
        alive = false;
      };
    } else if (payment === 'fail') {
      setSubmitError('Payment failed. Please try again or choose Cash on Delivery.');
    } else if (payment === 'cancel') {
      setSubmitError('Payment was cancelled. You can retry or choose another payment method.');
    } else if (payment === 'pending') {
      setSubmitError('Payment is pending verification. Please check Track Order shortly.');
    }
  }, [session, clearCart]);

  const currentDivObj = useMemo(
    () => BD_DIVISIONS.find((d) => d.name === division) ?? BD_DIVISIONS[0],
    [division],
  );
  const currentDistObj = useMemo(
    () =>
      currentDivObj.districts.find((d) => d.name === district) ?? currentDivObj.districts[0],
    [currentDivObj, district],
  );

  useEffect(() => {
    if (!defaultCustomer) return;
    setRecipientName((prev) => prev || defaultCustomer.user.name);
    setPhone((prev) => prev || defaultCustomer.user.phone);
    setEmail((prev) => prev || defaultCustomer.user.email);
    if (defaultCustomer.addr) {
      setDivision(defaultCustomer.addr.division);
      setDistrict(defaultCustomer.addr.district);
      setUpazila(defaultCustomer.addr.upazila);
      setStreetLine((prev) => prev || defaultCustomer.addr!.streetLine);
    }
  }, [defaultCustomer]);

  useEffect(() => {
    if (deliveryMethod === DeliveryMethod.OutletPickup) {
      if (deliveryZoneId !== 'zone-pickup') setDeliveryZoneId('zone-pickup');
      if (pickupOutletId !== selectedOutletId) setPickupOutletId(selectedOutletId);
    } else {
      const targetZone = district === 'Dhaka' ? 'zone-dhaka' : 'zone-outside';
      if (deliveryZoneId !== targetZone) setDeliveryZoneId(targetZone);
    }
  }, [
    deliveryMethod,
    district,
    selectedOutletId,
    deliveryZoneId,
    pickupOutletId,
    setDeliveryZoneId,
    setPickupOutletId,
  ]);

  const translateValidationKey = (key: string): string => {
    const clean = key.replace(/^validation\./, '') as keyof typeof dict.validation;
    return dict.validation[clean] ?? key;
  };

  const handleDivisionChange = (nextDiv: string) => {
    const divObj = BD_DIVISIONS.find((d) => d.name === nextDiv) ?? BD_DIVISIONS[0];
    const firstDist = divObj.districts[0];
    setDivision(divObj.name);
    setDistrict(firstDist.name);
    setUpazila(firstDist.upazilas[0] ?? '');
  };

  const handleDistrictChange = (nextDist: string) => {
    const distObj =
      currentDivObj.districts.find((d) => d.name === nextDist) ?? currentDivObj.districts[0];
    setDistrict(distObj.name);
    setUpazila(distObj.upazilas[0] ?? '');
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const activeOutlet: Outlet | undefined =
      outlets.find((o) => o.id === selectedOutletId) ?? outlets[0];
    if (!activeOutlet) {
      setSubmitError('Store outlets are still loading. Please try again in a moment.');
      return;
    }
    const normalizedPhone = normalizeBdPhone(phone);
    if (normalizedPhone !== phone) {
      setPhone(normalizedPhone);
    }

    const shippingSnapshot =
      deliveryMethod === DeliveryMethod.OutletPickup
        ? {
            recipientName: recipientName.trim(),
            phone: normalizedPhone,
            division: activeOutlet.division,
            district: activeOutlet.district,
            upazila: activeOutlet.nameEn,
            streetLine: `Pickup at ${activeOutlet.address}`,
          }
        : {
            recipientName: recipientName.trim(),
            phone: normalizedPhone,
            division,
            district,
            upazila,
            streetLine: streetLine.trim(),
          };

    const payload = {
      idempotencyKey: idempotencyKeyRef.current,
      outletId: activeOutlet.id,
      channel: OrderChannel.Web,
      deliveryMethod,
      deliveryZoneId:
        deliveryMethod === DeliveryMethod.OutletPickup
          ? 'zone-pickup'
          : district === 'Dhaka'
            ? 'zone-dhaka'
            : 'zone-outside',
      paymentMethod,
      shippingAddress: shippingSnapshot,
      email: email.trim(),
      deliveryNotes: deliveryNotes.trim(),
      couponCode,
      utmSource:
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('utm')
          : null,
      items,
      acceptedTerms,
    };

    const parsed = CheckoutInputSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const pathKey = issue.path.join('.');
        nextErrors[pathKey] = translateValidationKey(issue.message);
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const isApi = repositories.dataSource === 'api';
      // Pre-validate pricing, stock, and coupon against the authoritative
      // cart endpoint so users see a clear error before the order is created.
      const cartCheck = await repositories.cart.validate({
        outletId: parsed.data.outletId,
        items: parsed.data.items.map((item) => ({
          sku: item.variantSku,
          quantity: item.qty,
        })),
        couponCode: parsed.data.couponCode ?? null,
        deliveryZoneId:
          isApi && parsed.data.deliveryZoneId === 'zone-pickup'
            ? undefined
            : parsed.data.deliveryZoneId,
      });
      if (!cartCheck || cartCheck.grandTotalPoisha <= 0) {
        setSubmitError('Your bag could not be priced. Please review the items and try again.');
        return;
      }

      const res = await repositories.orders.createCheckoutOrder(
        parsed.data,
        session ?? undefined,
      );
      if (
        res.order.paymentMethod === PaymentProviderCode.Cod ||
        !res.initialAttempt
      ) {
        saveGuestOrderEntry(res.order);
        clearCart();
        setConfirmedOrder({ order: res.order, attempt: res.initialAttempt });
      } else {
        saveGuestOrderEntry(res.order);
        setGatewayState({ order: res.order, attempt: res.initialAttempt });
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message.replace(/^API \d+:\s*/, '')
          : 'Checkout failed.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const confirmedOrderId = confirmedOrder?.order.id ?? null;
  const confirmedOrderNumber = confirmedOrder?.order.orderNumber ?? null;
  const confirmedOrderPhone = confirmedOrder?.order.shippingAddress.phone ?? null;

  useEffect(() => {
    if (!confirmedOrderId || !confirmedOrderNumber || !confirmedOrderPhone) {
      setConfirmedBundle(null);
      return;
    }
    let cancelled = false;
    // SSLCommerz returns without the customer JWT. Use the public tracking
    // lookup for the confirmation bundle instead of the protected bundle API.
    const load = repositories.orders.trackByOrderNumber(confirmedOrderNumber, confirmedOrderPhone);
    void load
      .then((bundle) => {
        if (!cancelled && bundle) setConfirmedBundle(bundle);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [confirmedOrderId, confirmedOrderNumber, confirmedOrderPhone, session]);

  if (confirmedOrder) {
    const orderOutletId = confirmedOrder.order.outletId;
    const outlet: Outlet =
      confirmedBundle?.outlet ??
      outlets.find((o) => o.id === orderOutletId) ??
      outlets[0] ?? {
        id: orderOutletId,
        code: orderOutletId,
        invoicePrefix: orderOutletId,
        nameEn: orderOutletId,
        nameBn: orderOutletId,
        division: '',
        district: '',
        address: '',
        phone: '',
        hours: '',
        isActive: true,
      };
    const invoice = confirmedBundle?.invoice ?? null;
    const attempts =
      confirmedBundle?.attempts ??
      (confirmedOrder.attempt ? [confirmedOrder.attempt] : []);

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-white border border-emerald-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 shrink-0"><CheckCircle2 className="w-7 h-7 text-emerald-700" /></div>
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold text-stone-900">
                {dict.payment.confirmedTitle}
              </h1>
              <p className="text-sm text-stone-600">{dict.payment.confirmedSubtitle}</p>
            </div>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2 bg-stone-50 border border-stone-200 rounded-lg p-4 text-xs">
            <div>
              <dt className="text-stone-500">{dict.payment.orderNumber}</dt>
              <dd className="font-mono font-semibold text-stone-900 mt-0.5">
                {confirmedOrder.order.orderNumber}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">{dict.payment.invoiceNumber}</dt>
              <dd className="font-mono font-semibold text-stone-900 mt-0.5">
                {invoice?.invoiceNumber ?? 'Pending'}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">{dict.checkout.paymentMethod}</dt>
              <dd className="font-semibold text-stone-900 mt-0.5">
                {locale === 'bn'
                  ? selectedChannelOption.titleBn
                  : selectedChannelOption.titleEn}{' '}
                · {confirmedOrder.order.paymentStatus}
              </dd>
            </div>
            {confirmedOrder.attempt?.trxId && (
              <div>
                <dt className="text-stone-500">{dict.payment.trxId}</dt>
                <dd className="font-mono font-semibold text-teal-700 mt-0.5">
                  {confirmedOrder.attempt.trxId}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-stone-500">{dict.checkout.deliveryMethod}</dt>
              <dd className="font-semibold text-stone-900 mt-0.5">
                {confirmedOrder.order.deliveryMethod === DeliveryMethod.OutletPickup
                  ? `${dict.checkout.outletPickup} · ${locale === 'bn' ? outlet.nameBn : outlet.nameEn}`
                  : `${confirmedOrder.order.shippingAddress.streetLine}, ${confirmedOrder.order.shippingAddress.upazila}, ${confirmedOrder.order.shippingAddress.district}`}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">{dict.cart.grandTotal}</dt>
              <dd className="text-base font-bold text-stone-900 tabular-nums mt-0.5">
                {formatPrice(confirmedOrder.order.grandTotalPoisha)}
              </dd>
            </div>
          </dl>

          <div className="border-t border-stone-200 pt-4 space-y-2">
            <h2 className="text-xs font-semibold text-stone-900">
              {dict.checkout.orderSummary} ({formatCount(confirmedOrder.order.items.reduce((s, i) => s + i.qty, 0))})
            </h2>
            <ul className="divide-y divide-stone-100 text-xs">
              {confirmedOrder.order.items.map((item) => (
                <li key={item.id} className="py-2 flex items-center justify-between gap-3">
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

          {confirmedOrder.order.paymentMethod !== PaymentProviderCode.Cod && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {dict.payment.sandboxBadge}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() => setInvoiceModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              {dict.actions.viewInvoice}
            </button>
            <button
              type="button"
              onClick={() =>
                onTrackOrder(
                  confirmedOrder.order.orderNumber,
                  confirmedOrder.order.shippingAddress.phone,
                )
              }
              className="px-4 py-2.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
            >
              {dict.actions.trackOrderBtn}
            </button>
            <button
              type="button"
              onClick={onBackToShop}
              className="px-4 py-2.5 text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              {dict.actions.continueShopping}
            </button>
          </div>
        </div>

        <OrderInvoiceModal
          open={invoiceModalOpen}
          onClose={() => setInvoiceModalOpen(false)}
          order={confirmedOrder.order}
          outlet={outlet}
          invoice={invoice}
          attempts={attempts}
        />
      </div>
    );
  }

  if (gatewayState) {
    return (
      <div className="space-y-6">
        <PaymentGatewaySimulator
          order={gatewayState.order}
          attempt={gatewayState.attempt}
          channelHint={
            selectedChannelOption.channelHint === 'cod'
              ? 'card'
              : selectedChannelOption.channelHint
          }
          onPaymentSucceeded={(updatedOrder, updatedAttempt) => {
            saveGuestOrderEntry(updatedOrder);
            clearCart();
            setGatewayState(null);
            setConfirmedOrder({ order: updatedOrder, attempt: updatedAttempt });
          }}
          onSwitchedToCod={(updatedOrder) => {
            saveGuestOrderEntry(updatedOrder);
            clearCart();
            setGatewayState(null);
            setConfirmedOrder({ order: updatedOrder, attempt: null });
          }}
        />
      </div>
    );
  }

  if (gatewayResult) {
    const title = gatewayResult === 'fail' ? 'Payment failed' : gatewayResult === 'cancel' ? 'Payment cancelled' : 'Payment pending';
    const message = gatewayResult === 'fail'
      ? 'SSLCommerz could not complete this payment. Your stock reservation has not been charged.'
      : gatewayResult === 'cancel'
        ? 'You cancelled the payment. You can return to your bag and try again.'
        : 'We are still waiting for payment confirmation. Please check your order status shortly.';
    const failed = gatewayResult === 'fail';
    return <div className={`max-w-xl mx-auto mt-12 rounded-2xl border bg-white p-8 text-center shadow-sm ${failed ? 'border-rose-200' : 'border-amber-200'}`}>
      <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-3xl ${failed ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>{failed ? '×' : '!'}</div>
      <h1 className="mt-5 text-2xl font-semibold text-stone-900">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-stone-600">{message}</p>
      <button type="button" onClick={() => { setGatewayResult(null); window.history.replaceState({}, '', '/checkout'); }} className="mt-6 rounded-lg bg-stone-900 px-5 py-3 text-sm font-semibold text-white">Return to checkout</button>
    </div>;
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title={dict.checkout.emptyCartTitle}
        body={dict.checkout.emptyCartBody}
        action={
          <button
            type="button"
            onClick={onBackToShop}
            className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            {dict.actions.exploreCollection}
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 hover:text-teal-700 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {dict.actions.backToShop}
        </button>
        <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          {locale === 'bn' ? 'নিরাপদ চেকআউট · তাৎক্ষণিক স্টক সংরক্ষণ' : 'Secure Checkout · Instant Stock Hold'}
        </span>
      </div>

      <div className="space-y-1 border-b border-stone-200 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold text-stone-900">{dict.checkout.title}</h1>
          {!session && (
            <span className="text-xs font-medium text-teal-700">{dict.checkout.guestBadge}</span>
          )}
        </div>
        <p className="text-sm text-stone-600">{dict.checkout.subtitle}</p>
      </div>

      <form onSubmit={(e) => void handlePlaceOrder(e)} className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-6">
          {submitError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-stone-900">
              {dict.checkout.deliveryMethod}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setDeliveryMethod(DeliveryMethod.HomeDelivery)}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  deliveryMethod === DeliveryMethod.HomeDelivery
                    ? 'border-teal-700 bg-teal-50'
                    : 'border-stone-200 bg-white hover:border-stone-300'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                  <Truck className="w-4 h-4 text-teal-700" />
                  {dict.checkout.homeDelivery}
                </div>
                <p className="text-xs text-stone-600">{dict.checkout.homeDeliveryDesc}</p>
              </button>

              <button
                type="button"
                onClick={() => setDeliveryMethod(DeliveryMethod.OutletPickup)}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  deliveryMethod === DeliveryMethod.OutletPickup
                    ? 'border-teal-700 bg-teal-50'
                    : 'border-stone-200 bg-white hover:border-stone-300'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                  <MapPin className="w-4 h-4 text-teal-700" />
                  {dict.checkout.outletPickup}
                </div>
                <p className="text-xs text-stone-600">{dict.checkout.outletPickupDesc}</p>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="checkout-outlet" className="block text-xs font-medium text-stone-700">
                {dict.checkout.fulfillingOutlet}
              </label>
              <select
                id="checkout-outlet"
                value={selectedOutletId}
                onChange={(e) => {
                  setSelectedOutletId(e.target.value);
                  setPickupOutletId(e.target.value);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {locale === 'bn' ? o.nameBn : o.nameEn} ({o.code})
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-stone-900">
                {locale === 'bn' ? 'যোগাযোগ ও ঠিকানা' : 'Contact & Shipping Details'}
              </h2>
              {defaultCustomer && defaultCustomer.savedAddresses.length > 0 && (
                <select
                  aria-label={locale === 'bn' ? 'সংরক্ষিত ঠিকানা বেছে নিন' : 'Use saved address'}
                  defaultValue={defaultCustomer.savedAddresses[0]?.id ?? ''}
                  onChange={(e) => {
                    const chosen = defaultCustomer.savedAddresses.find(
                      (a) => a.id === e.target.value,
                    );
                    if (!chosen) return;
                    setDivision(chosen.division);
                    setDistrict(chosen.district);
                    setUpazila(chosen.upazila);
                    setStreetLine(chosen.streetLine);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {defaultCustomer.savedAddresses.map((addr) => (
                    <option key={addr.id} value={addr.id}>
                      {addr.label}: {addr.upazila}, {addr.district}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="checkout-name" className="block text-xs font-medium text-stone-700">
                  {dict.checkout.recipientName}
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  value={recipientName}
                  onChange={(e) => {
                    setRecipientName(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, 'shippingAddress.recipientName': '' }));
                  }}
                  placeholder="Tasnim Akter"
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                {fieldErrors['shippingAddress.recipientName'] && (
                  <p className="text-xs text-rose-700">
                    {fieldErrors['shippingAddress.recipientName']}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="checkout-phone" className="block text-xs font-medium text-stone-700">
                  {dict.checkout.phone}
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, 'shippingAddress.phone': '' }));
                  }}
                  onBlur={() => setPhone((prev) => normalizeBdPhone(prev))}
                  placeholder="01711223344"
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                <p className="text-[11px] text-stone-500">{dict.checkout.phoneHint}</p>
                {fieldErrors['shippingAddress.phone'] && (
                  <p className="text-xs text-rose-700">{fieldErrors['shippingAddress.phone']}</p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="checkout-email" className="block text-xs font-medium text-stone-700">
                {dict.checkout.email}
              </label>
              <input
                id="checkout-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, email: '' }));
                }}
                placeholder="name@example.bd"
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              {fieldErrors['email'] && (
                <p className="text-xs text-rose-700">{fieldErrors['email']}</p>
              )}
            </div>

            {deliveryMethod === DeliveryMethod.HomeDelivery && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="checkout-division"
                      className="block text-xs font-medium text-stone-700"
                    >
                      {dict.checkout.division}
                    </label>
                    <select
                      id="checkout-division"
                      value={division}
                      onChange={(e) => handleDivisionChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                    >
                      {BD_DIVISIONS.map((div) => (
                        <option key={div.name} value={div.name}>
                          {div.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="checkout-district"
                      className="block text-xs font-medium text-stone-700"
                    >
                      {dict.checkout.district}
                    </label>
                    <select
                      id="checkout-district"
                      value={district}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                    >
                      {currentDivObj.districts.map((dist) => (
                        <option key={dist.name} value={dist.name}>
                          {dist.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="checkout-upazila"
                      className="block text-xs font-medium text-stone-700"
                    >
                      {dict.checkout.upazila}
                    </label>
                    <select
                      id="checkout-upazila"
                      value={upazila}
                      onChange={(e) => setUpazila(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                    >
                      {currentDistObj.upazilas.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="checkout-street"
                    className="block text-xs font-medium text-stone-700"
                  >
                    {dict.checkout.streetLine}
                  </label>
                  <input
                    id="checkout-street"
                    type="text"
                    value={streetLine}
                    onChange={(e) => {
                      setStreetLine(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, 'shippingAddress.streetLine': '' }));
                    }}
                    placeholder="House 42, Road 27, Dhanmondi"
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                  {fieldErrors['shippingAddress.streetLine'] && (
                    <p className="text-xs text-rose-700">
                      {fieldErrors['shippingAddress.streetLine']}
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1">
              <label htmlFor="checkout-notes" className="block text-xs font-medium text-stone-700">
                {dict.checkout.deliveryNotes}
              </label>
              <input
                id="checkout-notes"
                type="text"
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="Call 15 mins prior to arrival"
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </section>

          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-stone-900">
              {dict.checkout.paymentMethod}
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {PAYMENT_CHANNELS.map((method) => {
                const selected = paymentChannel === method.id;
                return (
                  <label
                    key={method.id}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                      selected
                        ? 'border-teal-700 bg-teal-50'
                        : 'border-stone-200 bg-white hover:border-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      checked={selected}
                      onChange={() => setPaymentChannel(method.id)}
                      className="mt-1 text-teal-700 focus:ring-teal-700"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${method.accentClass}`}
                          aria-hidden="true"
                        />
                        <span>{locale === 'bn' ? method.titleBn : method.titleEn}</span>
                      </p>
                      <p className="text-xs text-stone-600 mt-0.5">
                        {locale === 'bn' ? method.descBn : method.descEn}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <label className="flex items-start gap-2.5 text-xs text-stone-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 rounded border-stone-300 text-teal-700 focus:ring-teal-700"
              />
              <span>{dict.checkout.termsLabel}</span>
            </label>
            {fieldErrors['acceptedTerms'] && (
              <p className="text-xs text-rose-700">{fieldErrors['acceptedTerms']}</p>
            )}
          </section>
        </div>

        <aside className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-5 lg:sticky lg:top-24">
          <h2 className="text-base font-semibold text-stone-900 border-b border-stone-200 pb-3">
            {dict.checkout.orderSummary} ({formatCount(items.reduce((s, i) => s + i.qty, 0))})
          </h2>

          <ul className="divide-y divide-stone-100 max-h-72 overflow-y-auto">
            {validation.lines.map((line) => {
              const name = locale === 'bn' ? line.productNameBn : line.productNameEn;
              return (
                <li key={line.variantSku} className="py-3 first:pt-0 flex items-center gap-3">
                  <div className="w-12 h-12 rounded-md overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                    <ProductImageFrame
                      src={line.imageUrl}
                      alt={name}
                      colorHex={line.colorHex}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-stone-900 truncate">{name}</p>
                    <p className="text-[11px] text-stone-500">
                      {line.colorName} · {line.size} · ×{formatCount(line.requestedQty)}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-stone-900 tabular-nums">
                    {formatPrice(line.lineTotalPoisha)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-stone-200 pt-4 space-y-1.5">
            <label htmlFor="checkout-coupon-input" className="block text-xs font-medium text-stone-700">
              {locale === 'bn' ? 'প্রোমো কোড' : 'Promo / Coupon Code'}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="checkout-coupon-input"
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder={dict.cart.couponPlaceholder}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-stone-300 rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <button
                type="button"
                onClick={() => applyCoupon(couponInput.trim() || null)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-stone-800 hover:bg-stone-900 rounded-lg cursor-pointer"
              >
                {dict.actions.applyCoupon}
              </button>
              {couponCode && (
                <button
                  type="button"
                  onClick={() => {
                    setCouponInput('');
                    applyCoupon(null);
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-stone-600 border border-stone-300 rounded-lg hover:bg-stone-50 cursor-pointer"
                >
                  {dict.actions.remove}
                </button>
              )}
            </div>
            {validation.couponError && (
              <p className="text-xs text-rose-700 font-medium">{validation.couponError}</p>
            )}
          </div>

          <dl className="space-y-1.5 text-xs tabular-nums border-t border-stone-200 pt-4">
            <div className="flex justify-between text-stone-600">
              <dt>{dict.cart.subtotal}</dt>
              <dd>{formatPrice(validation.subtotalPoisha)}</dd>
            </div>
            {validation.discountPoisha > 0 && (
              <div className="flex justify-between text-teal-700 font-medium">
                <dt>
                  {dict.cart.discount} ({couponCode})
                </dt>
                <dd>-{formatPrice(validation.discountPoisha)}</dd>
              </div>
            )}
            <div className="flex justify-between text-stone-600">
              <dt>{dict.cart.vat}</dt>
              <dd>{formatPrice(validation.vatPoisha)}</dd>
            </div>
            <div className="flex justify-between text-stone-600">
              <dt>{dict.cart.deliveryFee}</dt>
              <dd>
                {validation.deliveryFeePoisha === 0
                  ? dict.cart.freeDelivery
                  : formatPrice(validation.deliveryFeePoisha)}
              </dd>
            </div>
            <div className="flex justify-between text-base font-bold text-stone-900 border-t border-stone-200 pt-2.5">
              <dt>{dict.cart.grandTotal}</dt>
              <dd>{formatPrice(validation.grandTotalPoisha)}</dd>
            </div>
          </dl>

          <button
            type="submit"
            disabled={submitting || validation.hasIssues}
            className="w-full py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting
              ? '...'
              : paymentMethod === PaymentProviderCode.Cod
                ? dict.actions.placeOrder
                : dict.actions.payNow}
          </button>
        </aside>
      </form>
    </div>
  );
}
