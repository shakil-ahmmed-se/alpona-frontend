/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Tag,
  Truck,
  XCircle,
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
  OrderPaymentStatus,
  PaymentProviderCode,
  Role,
  type CustomerAddress,
  type Order,
  type Outlet,
  type PaymentAttempt,
} from '../../shared/types/domain';
import { EmptyState, ProductImageFrame } from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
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

function formatOrderTimestamp(iso: string, locale: 'en' | 'bn'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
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
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentResultFailed, setPaymentResultFailed] = useState(false);
  const paymentRedirectHandledRef = useRef(false);

  // Handles the browser landing back from the payment gateway:
  //   /checkout?payment=fail | cancel | pending
  //   /checkout?payment=success&resultToken=<signed one-time token>
  useEffect(() => {
    if (paymentRedirectHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    if (!payment) return;
    paymentRedirectHandledRef.current = true;

    const cleanPaymentUrl = () => {
      window.history.replaceState({}, '', window.location.pathname);
    };

    if (payment === 'fail' || payment === 'cancel' || payment === 'pending') {
      cleanPaymentUrl();
      setGatewayResult(payment);
      return;
    }
    if (payment !== 'success') return;

    const resultToken = params.get('resultToken');
    if (!resultToken) {
      setPaymentResultFailed(true);
      return;
    }

    let alive = true;
    setVerifyingPayment(true);
    // Gateway callbacks do not carry the customer JWT. Use the narrowly scoped
    // public endpoint that only returns already-paid orders, and run the raw
    // backend payload through the repository mapper so the domain `Order`
    // shape (camelCase items, lowercase enums, address fields) is consistent.
    void repositories.orders
      .getPaymentResult(resultToken)
      .then((order) => {
        if (!alive) return;
        if (!order) {
          // Keep resultToken in the URL so "Try Again" can reload and re-verify.
          setPaymentResultFailed(true);
          return;
        }
        saveGuestOrderEntry(order);
        clearCart();
        cleanPaymentUrl();
        setConfirmedOrder({ order, attempt: null });
      })
      .catch(() => {
        if (!alive) return;
        setPaymentResultFailed(true);
      })
      .finally(() => {
        if (alive) setVerifyingPayment(false);
      });

    return () => {
      alive = false;
    };
  }, [clearCart]);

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
    const order = confirmedOrder.order;
    const orderOutletId = order.outletId;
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
    const trxId =
      attempts.find((attempt) => attempt.trxId)?.trxId ?? confirmedOrder.attempt?.trxId ?? null;
    const isCod = order.paymentMethod === PaymentProviderCode.Cod;
    const isPaid = order.paymentStatus === OrderPaymentStatus.Paid;
    const heroIsSuccess =
      isPaid || isCod || order.paymentStatus === OrderPaymentStatus.PendingPayment;
    const paymentMethodLabel = isCod
      ? dict.checkout.codTitle
      : order.paymentMethod === PaymentProviderCode.Bkash
        ? dict.checkout.bkashTitle
        : dict.checkout.sslTitle;
    const statusBadge =
      order.paymentStatus === OrderPaymentStatus.Paid
        ? { label: dict.payment.paidBadge, className: 'border-success-line bg-success-soft text-success' }
        : order.paymentStatus === OrderPaymentStatus.CodPending
          ? { label: dict.payment.codBadge, className: 'border-warning-line bg-warning-soft text-warning' }
          : order.paymentStatus === OrderPaymentStatus.PendingPayment
            ? { label: dict.payment.pendingBadge, className: 'border-warning-line bg-warning-soft text-warning' }
            : order.paymentStatus === OrderPaymentStatus.PaymentFailed
              ? { label: dict.payment.failedBadge, className: 'border-error-line bg-error-soft text-error' }
              : order.paymentStatus === OrderPaymentStatus.Cancelled
                ? { label: dict.payment.cancelledBadge, className: 'border-error-line bg-error-soft text-error' }
                : order.paymentStatus === OrderPaymentStatus.Refunded
                  ? { label: dict.payment.refundedBadge, className: 'border-info-line bg-info-soft text-info' }
                  : { label: dict.payment.expiredBadge, className: 'border-line bg-surface text-secondary' };
    const heroEyebrow = isPaid
      ? dict.payment.paidEyebrow
      : isCod
        ? dict.payment.codEyebrow
        : dict.payment.resultEyebrow;
    const totalUnits = order.items.reduce((sum, item) => sum + item.qty, 0);
    const firstStep = isPaid
      ? { title: dict.payment.nextStepPaidTitle, body: dict.payment.nextStepPaidBody }
      : isCod
        ? {
            title: dict.payment.nextStepCodTitle,
            body: dict.payment.nextStepCodBody.replace(
              '{amount}',
              formatPrice(order.grandTotalPoisha),
            ),
          }
        : { title: dict.payment.nextStepPendingTitle, body: dict.payment.nextStepPendingBody };
    const isPickup = order.deliveryMethod === DeliveryMethod.OutletPickup;
    const pickupOutletName = locale === 'bn' ? outlet.nameBn : outlet.nameEn;
    const streetAddress = (isPickup
      ? [dict.checkout.outletPickup, pickupOutletName, outlet.address]
      : [
          order.shippingAddress.streetLine,
          order.shippingAddress.upazila,
          order.shippingAddress.district,
          order.shippingAddress.division,
        ]
    )
      .filter(Boolean)
      .join(', ');
    const displayInvoiceNumber =
      invoice?.invoiceNumber ?? `${outlet.invoicePrefix}-PROFORMA-${order.orderNumber}`;

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <section className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-[0_28px_70px_-40px_rgba(36,36,36,0.35)]">
          {/* Hero */}
          <div
            className={`border-b px-6 py-7 sm:px-8 ${
              heroIsSuccess
                ? 'border-success-line bg-success-soft'
                : 'border-warning-line bg-warning-soft'
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <span
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border bg-canvas ${
                  heroIsSuccess
                    ? 'border-success-line text-success'
                    : 'border-warning-line text-warning'
                }`}
              >
                {heroIsSuccess ? (
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                ) : (
                  <Clock className="h-7 w-7" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 space-y-1.5">
                <p
                  className={`storefront-eyebrow ${
                    heroIsSuccess ? 'text-success' : 'text-warning'
                  }`}
                >
                  {heroEyebrow}
                </p>
                <h1 className="font-display text-2xl font-semibold leading-tight text-primary sm:text-[1.75rem]">
                  {dict.payment.confirmedTitle}
                </h1>
                <p className="max-w-xl text-sm leading-relaxed text-secondary">
                  {dict.payment.confirmedSubtitle}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-6 px-6 py-6 sm:px-8">
            {/* Snapshot bar */}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3.5">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {dict.payment.orderNumber}
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-primary">
                  {order.orderNumber}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge.className}`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                {statusBadge.label}
              </span>
              <div className="text-left sm:text-right">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {isPaid
                    ? dict.payment.amountPaid
                    : isCod
                      ? dict.payment.amountDue
                      : dict.cart.grandTotal}
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-primary">
                  {formatPrice(order.grandTotalPoisha)}
                </p>
              </div>
            </div>

            {/* Details */}
            <div className="space-y-3">
              <h2 className="font-sans text-sm font-semibold text-primary">{dict.payment.detailsTitle}</h2>
              <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-line bg-canvas p-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-muted">{dict.payment.invoiceNumber}</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-primary">
                    {displayInvoiceNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{dict.checkout.paymentMethod}</dt>
                  <dd className="mt-0.5 font-semibold text-primary">{paymentMethodLabel}</dd>
                </div>
                {trxId && (
                  <div>
                    <dt className="text-muted">{dict.payment.trxId}</dt>
                    <dd className="mt-0.5 break-all font-mono font-semibold text-success">
                      {trxId}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-muted">{dict.payment.placedOn}</dt>
                  <dd className="mt-0.5 font-medium text-primary">
                    {formatOrderTimestamp(order.createdAt, locale)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Items + payment summary */}
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="space-y-3 lg:col-span-3">
                <h2 className="font-sans text-sm font-semibold text-primary">
                  {dict.checkout.orderSummary} ({formatCount(totalUnits)})
                </h2>
                <ul className="divide-y divide-line rounded-xl border border-line bg-canvas">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-primary">{item.productName}</p>
                        <p className="mt-0.5 text-[11px] text-secondary">
                          {item.colorName} · {item.size} · ×{formatCount(item.qty)}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums text-primary">
                        {formatPrice(item.lineTotalPoisha)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 lg:col-span-2">
                <h2 className="font-sans text-sm font-semibold text-primary">
                  {dict.payment.paymentSummaryTitle}
                </h2>
                <dl className="space-y-2 rounded-xl border border-line bg-surface p-4 text-xs tabular-nums">
                  <div className="flex justify-between text-secondary">
                    <dt>{dict.cart.subtotal}</dt>
                    <dd>{formatPrice(order.subtotalPoisha)}</dd>
                  </div>
                  {order.discountPoisha > 0 && (
                    <div className="flex justify-between font-medium text-success">
                      <dt>
                        {dict.cart.discount}
                        {order.couponCode ? ` (${order.couponCode})` : ''}
                      </dt>
                      <dd>-{formatPrice(order.discountPoisha)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-secondary">
                    <dt>{dict.cart.vat}</dt>
                    <dd>{formatPrice(order.vatPoisha)}</dd>
                  </div>
                  <div className="flex justify-between text-secondary">
                    <dt>{dict.cart.deliveryFee}</dt>
                    <dd>
                      {order.deliveryFeePoisha === 0
                        ? dict.cart.freeDelivery
                        : formatPrice(order.deliveryFeePoisha)}
                    </dd>
                  </div>
                  <div
                    className={`mt-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-sm font-bold ${
                      isPaid
                        ? 'border-success-line bg-success-soft text-success'
                        : 'border-line bg-canvas text-primary'
                    }`}
                  >
                    <dt>
                      {isPaid
                        ? dict.payment.amountPaid
                        : isCod
                          ? dict.payment.amountDue
                          : dict.cart.grandTotal}
                    </dt>
                    <dd>{formatPrice(order.grandTotalPoisha)}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Delivery */}
            <div className="space-y-3">
              <h2 className="font-sans text-sm font-semibold text-primary">
                {dict.payment.deliveryDetailsTitle}
              </h2>
              <div className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-4 text-xs">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-wine">
                  {isPickup ? (
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Truck className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-primary">
                    {isPickup ? dict.checkout.outletPickup : dict.checkout.homeDelivery}
                  </p>
                  <p className="leading-relaxed text-secondary">
                    {streetAddress}
                  </p>
                  <p className="text-secondary">
                    {order.shippingAddress.recipientName} ·{' '}
                    <span className="font-mono">{order.shippingAddress.phone}</span>
                  </p>
                  {order.deliveryNotes && (
                    <p className="italic text-secondary">“{order.deliveryNotes}”</p>
                  )}
                </div>
              </div>
            </div>

            {/* Next steps */}
            <div className="space-y-3">
              <h2 className="font-sans text-sm font-semibold text-primary">{dict.payment.nextStepsTitle}</h2>
              <ol className="grid gap-3 sm:grid-cols-3">
                <li className="space-y-1.5 rounded-xl border border-line bg-surface p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-success-line bg-canvas text-success">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <p className="text-xs font-semibold text-primary">{firstStep.title}</p>
                  <p className="text-[11px] leading-relaxed text-secondary">{firstStep.body}</p>
                </li>
                <li className="space-y-1.5 rounded-xl border border-line bg-surface p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-canvas text-wine">
                    <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <p className="text-xs font-semibold text-primary">
                    {dict.payment.nextStepPackTitle}
                  </p>
                  <p className="text-[11px] leading-relaxed text-secondary">
                    {dict.payment.nextStepPackBody}
                  </p>
                </li>
                <li className="space-y-1.5 rounded-xl border border-line bg-surface p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-canvas text-wine">
                    <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <p className="text-xs font-semibold text-primary">
                    {dict.payment.nextStep3Title}
                  </p>
                  <p className="text-[11px] leading-relaxed text-secondary">
                    {dict.payment.nextStep3Body}
                  </p>
                </li>
              </ol>
            </div>

            {!isCod && (
              <div className="flex items-start gap-2.5 rounded-lg border border-warning-line bg-warning-soft px-3.5 py-2.5 text-[11px] leading-relaxed text-warning">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{dict.payment.sandboxBadge}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-5">
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="btn btn-primary"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                {dict.actions.viewInvoice}
              </button>
              <button
                type="button"
                onClick={() => onTrackOrder(order.orderNumber, order.shippingAddress.phone)}
                className="btn btn-secondary"
              >
                {dict.actions.trackOrderBtn}
              </button>
              <button type="button" onClick={onBackToShop} className="btn btn-ghost">
                {dict.actions.continueShopping}
              </button>
            </div>
          </div>
        </section>

        <OrderInvoiceModal
          open={invoiceModalOpen}
          onClose={() => setInvoiceModalOpen(false)}
          order={order}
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

  if (verifyingPayment) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-canvas px-6 py-10 text-center shadow-sm"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-info-line bg-info-soft text-info">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-semibold text-primary">
              {dict.payment.verifyingTitle}
            </h1>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-secondary">
              {dict.payment.verifyingBody}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (paymentResultFailed) {
    return (
      <div className="mx-auto max-w-2xl py-2">
        <section className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-[0_28px_70px_-40px_rgba(36,36,36,0.35)]">
          <div className="border-b border-warning-line bg-warning-soft px-6 py-8 text-center sm:px-10">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-warning-line bg-canvas text-warning">
              <AlertCircle className="h-8 w-8" aria-hidden="true" />
            </span>
            <p className="storefront-eyebrow mt-4 text-warning">{dict.payment.resultEyebrow}</p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold text-primary sm:text-3xl">
              {dict.payment.verifyErrorTitle}
            </h1>
            <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-ink-soft">
              {dict.payment.verifyErrorBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 px-6 py-6 sm:px-10">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn btn-primary"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {dict.actions.retry}
            </button>
            <button
              type="button"
              onClick={() => onTrackOrder('', '')}
              className="btn btn-secondary"
            >
              {dict.actions.trackOrderBtn}
            </button>
            <button type="button" onClick={onBackToShop} className="btn btn-ghost">
              {dict.actions.backToShop}
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (gatewayResult) {
    const canReturnToCheckout = items.length > 0;
    const tone =
      gatewayResult === 'fail'
        ? {
            band: 'border-error-line bg-error-soft',
            ring: 'border-error-line bg-canvas text-error',
            eyebrow: 'text-error',
            dot: 'bg-error',
          }
        : {
            band: 'border-warning-line bg-warning-soft',
            ring: 'border-warning-line bg-canvas text-warning',
            eyebrow: 'text-warning',
            dot: 'bg-warning',
          };
    const ResultIcon = gatewayResult === 'fail' ? XCircle : gatewayResult === 'cancel' ? Ban : Clock;
    const title =
      gatewayResult === 'fail'
        ? dict.payment.failTitle
        : gatewayResult === 'cancel'
          ? dict.payment.cancelTitle
          : dict.payment.pendingTitle;
    const body =
      gatewayResult === 'fail'
        ? dict.payment.failBody
        : gatewayResult === 'cancel'
          ? dict.payment.cancelBody
          : dict.payment.pendingBody;
    const guidanceTitle =
      gatewayResult === 'pending'
        ? dict.payment.pendingGuidanceTitle
        : dict.payment.guidanceTitle;
    const tips =
      gatewayResult === 'fail'
        ? [dict.payment.failTip1, dict.payment.failTip2, dict.payment.failTip3]
        : gatewayResult === 'cancel'
          ? [dict.payment.cancelTip1, dict.payment.cancelTip2]
          : [dict.payment.pendingTip1, dict.payment.pendingTip2, dict.payment.pendingTip3];

    const backToCheckout = () => {
      setGatewayResult(null);
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/checkout');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    let primaryLabel: string;
    let onPrimary: () => void;
    if (gatewayResult === 'pending') {
      primaryLabel = dict.actions.trackOrderBtn;
      onPrimary = () => onTrackOrder('', '');
    } else if (canReturnToCheckout) {
      primaryLabel =
        gatewayResult === 'fail' ? dict.payment.failTryAgain : dict.payment.cancelBackCheckout;
      onPrimary = backToCheckout;
    } else {
      primaryLabel = dict.actions.backToShop;
      onPrimary = onBackToShop;
    }

    return (
      <div className="mx-auto max-w-2xl space-y-4 py-2">
        <section className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-[0_28px_70px_-40px_rgba(36,36,36,0.35)]">
          <div className={`border-b px-6 py-8 text-center sm:px-10 ${tone.band}`}>
            <span
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full border ${tone.ring}`}
            >
              <ResultIcon className="h-8 w-8" aria-hidden="true" />
            </span>
            <p className={`storefront-eyebrow mt-4 ${tone.eyebrow}`}>
              {dict.payment.resultEyebrow}
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold text-primary sm:text-3xl">
              {title}
            </h1>
            <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-ink-soft">{body}</p>
          </div>
          <div className="space-y-5 px-6 py-6 sm:px-10">
            <div className="rounded-xl border border-line bg-surface p-4">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-secondary">
                {guidanceTitle}
              </h2>
              <ul className="mt-3 space-y-2.5">
                {tips.map((tip) => (
                  <li
                    key={tip}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-soft"
                  >
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`}
                      aria-hidden="true"
                    />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={onPrimary} className="btn btn-primary">
                {gatewayResult === 'fail' && canReturnToCheckout && (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                {primaryLabel}
              </button>
              {gatewayResult === 'pending' ? (
                <button type="button" onClick={onBackToShop} className="btn btn-secondary">
                  {dict.actions.backToShop}
                </button>
              ) : (
                <>
                  {canReturnToCheckout && (
                    <button type="button" onClick={onBackToShop} className="btn btn-secondary">
                      {dict.actions.backToShop}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onTrackOrder('', '')}
                    className="btn btn-ghost"
                  >
                    {dict.actions.trackOrderBtn}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
        <p className="mx-auto max-w-xl text-center text-xs leading-relaxed text-secondary">
          {dict.payment.helpHint}
        </p>
      </div>
    );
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
