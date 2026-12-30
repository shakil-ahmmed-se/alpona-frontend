/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { OrderTrackingBundle } from '../../services/repositories/interfaces';
import { BD_DIVISIONS } from '../../mocks/data/bdLocations';
import { StaffQuickOrderSchema } from '../../shared/schemas/domain';
import {
  DeliveryMethod,
  OrderChannel,
  PaymentProviderCode,
  type Customer,
  type DeliveryZone,
  type InventoryItem,
  type Outlet,
  type Product,
  type Variant,
} from '../../shared/types/domain';
import { calculateLineTotalPoisha, calculateOrderTotals } from '../../shared/utils/money';
import { ROLE_LIMITS } from '../auth-rbac/permissions';
import { computeDeliveryFeePoisha } from '../cart/cartMath';

export interface SocialOrderPrefill {
  recipientName?: string;
  phone?: string;
  channel?: OrderChannel;
  deliveryNotes?: string;
  /** Variant SKU to pre-add to the order when stock exists at the outlet. */
  sku?: string;
  sourceConversationId?: string;
}

interface SocialPosOrderModalProps {
  open: boolean;
  onClose: () => void;
  outlets: Outlet[];
  initialOutletId: string;
  inventory: InventoryItem[];
  products: Product[];
  variants: Variant[];
  prefill?: SocialOrderPrefill | null;
  onOrderCreated: (bundle: OrderTrackingBundle) => Promise<void>;
}

interface PosLineItem {
  variant: Variant;
  productName: string;
  unitPricePoisha: number;
  qty: number;
  available: number;
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000001';
}

export function SocialPosOrderModal({
  open,
  onClose,
  outlets,
  initialOutletId,
  inventory,
  products,
  variants,
  prefill,
  onOrderCreated,
}: SocialPosOrderModalProps) {
  const { session, handleApiError } = useAuth();
  const { locale, dict, formatPrice, formatCount } = useI18n();

  const visibleOutlets = useMemo(() => {
    if (!session) return [];
    if (session.user.role === 'admin') return outlets;
    return outlets.filter((o) => session.user.outletIds.includes(o.id));
  }, [outlets, session]);

  const defaultOutletId =
    initialOutletId && initialOutletId !== 'ALL'
      ? initialOutletId
      : visibleOutlets[0]?.id ?? 'out-dhn';

  const [outletId, setOutletId] = useState(defaultOutletId);
  const [channel, setChannel] = useState<OrderChannel>(OrderChannel.Facebook);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>(DeliveryMethod.HomeDelivery);
  const [paymentMethod, setPaymentMethod] = useState<PaymentProviderCode>(PaymentProviderCode.Cod);
  const [collectPaymentNow, setCollectPaymentNow] = useState(false);

  const [phone, setPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Dhanmondi');
  const [streetLine, setStreetLine] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [staffDiscountInput, setStaffDiscountInput] = useState('0');
  const [skuSearch, setSkuSearch] = useState('');

  const [lines, setLines] = useState<PosLineItem[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [customerLookup, setCustomerLookup] = useState<Customer | null | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(createUuid());

  useEffect(() => {
    if (!open) return;
    idempotencyKeyRef.current = createUuid();
    setOutletId(defaultOutletId);
    setErrorMsg(null);
    void repositories.settings.listDeliveryZones().then(setZones);
  }, [open, defaultOutletId]);

  // Apply Social Inbox prefill (customer name, phone, channel, notes, product)
  // once per modal open so staff only review and confirm the order.
  useEffect(() => {
    if (!open || !prefill) return;
    if (prefill.recipientName !== undefined) setRecipientName(prefill.recipientName);
    if (prefill.phone !== undefined) setPhone(prefill.phone);
    if (prefill.deliveryNotes !== undefined) setDeliveryNotes(prefill.deliveryNotes);
    if (prefill.channel) {
      setChannel(prefill.channel);
      if (prefill.channel !== OrderChannel.Pos) {
        setDeliveryMethod(DeliveryMethod.HomeDelivery);
        setCollectPaymentNow(false);
      }
    }
    if (prefill.sku) {
      const variant = variants.find((v) => v.sku === prefill.sku);
      const product = variant ? products.find((p) => p.id === variant.productId) : null;
      const stockRow = variant
        ? inventory.find((r) => r.variantId === variant.id && r.outletId === defaultOutletId)
        : null;
      const available = stockRow ? Math.max(0, stockRow.onHand - stockRow.reserved) : 0;
      if (variant && product && available > 0) {
        setLines([
          {
            variant,
            productName: product.nameEn,
            unitPricePoisha:
              variant.priceOverridePoisha ??
              product.discountPricePoisha ??
              product.basePricePoisha,
            qty: 1,
            available,
          },
        ]);
      } else {
        setLines([]);
      }
    }
    // `prefill` is a new object only when the inbox opens the modal again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const outletStockByVariant = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of inventory) {
      if (row.outletId === outletId) {
        map.set(row.variantId, Math.max(0, row.onHand - row.reserved));
      }
    }
    return map;
  }, [inventory, outletId]);

  const searchableVariants = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return variants
      .map((v) => {
        const prod = productById.get(v.productId);
        const available = outletStockByVariant.get(v.id) ?? 0;
        const unitPrice =
          v.priceOverridePoisha ?? prod?.discountPricePoisha ?? prod?.basePricePoisha ?? 0;
        return { variant: v, product: prod, available, unitPrice };
      })
      .filter((entry) => {
        if (!entry.product || entry.available <= 0) return false;
        if (!q) return true;
        return (
          entry.variant.sku.toLowerCase().includes(q) ||
          entry.product.nameEn.toLowerCase().includes(q) ||
          entry.variant.colorName.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [variants, productById, outletStockByVariant, skuSearch]);

  if (!open || !session) return null;

  const roleMaxDiscount = ROLE_LIMITS[session.user.role].maxDiscountPercent;
  const parsedDiscountPct = Math.max(0, Number(staffDiscountInput) || 0);

  const selectedDivisionObj = BD_DIVISIONS.find((d) => d.name === division) ?? BD_DIVISIONS[0];
  const selectedDistrictObj =
    selectedDivisionObj.districts.find((d) => d.name === district) ??
    selectedDivisionObj.districts[0];

  const lineTotals = lines.map((l) => calculateLineTotalPoisha(l.unitPricePoisha, l.qty));
  const rawSubtotal = lineTotals.reduce((s, n) => s + n, 0);
  const discountPoisha = Math.round((rawSubtotal * parsedDiscountPct) / 100);
  const deliveryZoneId =
    deliveryMethod === DeliveryMethod.OutletPickup
      ? 'zone-pickup'
      : division === 'Dhaka'
        ? 'zone-dhaka'
        : 'zone-outside';
  const activeZone = zones.find((z) => z.id === deliveryZoneId);
  const deliveryFeePoisha = computeDeliveryFeePoisha(activeZone, rawSubtotal - discountPoisha);

  const totals = calculateOrderTotals({
    lineTotalsPoisha: lineTotals,
    discountPoisha,
    vatRatePercent: 7.5,
    deliveryFeePoisha,
  });

  async function handleLookupCustomer() {
    if (!session || !phone.trim()) return;
    setErrorMsg(null);
    try {
      const found = await repositories.customers.findByPhone(session, phone.trim());
      setCustomerLookup(found);
      if (found) {
        setRecipientName(found.name);
      }
    } catch (err) {
      setErrorMsg(handleApiError(err));
    }
  }

  function handleAddVariant(entry: (typeof searchableVariants)[number]) {
    if (!entry.product) return;
    setLines((prev) => {
      const existing = prev.find((l) => l.variant.id === entry.variant.id);
      if (existing) {
        return prev.map((l) =>
          l.variant.id === entry.variant.id
            ? { ...l, qty: Math.min(l.qty + 1, Math.min(5, entry.available)) }
            : l,
        );
      }
      return [
        ...prev,
        {
          variant: entry.variant,
          productName: entry.product!.nameEn,
          unitPricePoisha: entry.unitPrice,
          qty: 1,
          available: entry.available,
        },
      ];
    });
  }

  function handleChannelChange(next: OrderChannel) {
    setChannel(next);
    if (next === OrderChannel.Pos) {
      setDeliveryMethod(DeliveryMethod.OutletPickup);
      setCollectPaymentNow(true);
      if (!streetLine.trim()) {
        setStreetLine('Walk-in Counter Sale');
      }
    } else {
      setDeliveryMethod(DeliveryMethod.HomeDelivery);
      setCollectPaymentNow(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setErrorMsg(null);

    if (parsedDiscountPct > roleMaxDiscount) {
      setErrorMsg(
        `Discount ${parsedDiscountPct}% exceeds ${session.user.role} ceiling of ${roleMaxDiscount}%.`,
      );
      return;
    }

    const effectiveStreet =
      deliveryMethod === DeliveryMethod.OutletPickup && !streetLine.trim()
        ? 'Outlet Pickup Counter'
        : streetLine;

    const candidate = {
      idempotencyKey: idempotencyKeyRef.current,
      outletId,
      channel,
      deliveryMethod,
      deliveryZoneId,
      paymentMethod,
      shippingAddress: {
        recipientName,
        phone,
        division,
        district,
        upazila,
        streetLine: effectiveStreet,
      },
      email: '',
      deliveryNotes,
      couponCode: null,
      utmSource: channel === OrderChannel.Facebook ? 'fb_inbox' : null,
      items: lines.map((l) => ({ variantSku: l.variant.sku, qty: l.qty })),
      staffDiscountPercent: parsedDiscountPct,
      collectPaymentNow,
      acceptedTerms: true as const,
    };

    const parsed = StaffQuickOrderSchema.safeParse(candidate);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msgKey = firstIssue.message.replace('validation.', '');
      setErrorMsg(
        (dict.validation as Record<string, string>)[msgKey] ?? firstIssue.message,
      );
      return;
    }

    setSubmitting(true);
    try {
      const bundle = await repositories.orders.createStaffOrder(session, parsed.data);
      // Leave an internal timeline note on the originating social conversation
      // so staff can see the order number and total without leaving the chat.
      if (prefill?.sourceConversationId && session) {
        try {
          const itemCount = bundle.order.items.reduce((sum, item) => sum + item.qty, 0);
          const socialT = dict.backoffice.socialInbox as unknown as Record<string, string>;
          const note = String(socialT.orderNote ?? '')
            .replace('{order}', bundle.order.orderNumber)
            .replace('{items}', formatCount(itemCount))
            .replace('{total}', formatPrice(bundle.order.grandTotalPoisha));
          if (note.trim()) {
            await repositories.socialInbox.addNote(
              session,
              prefill.sourceConversationId,
              note,
            );
          }
        } catch {
          // The order already exists; failing to add the timeline note must not block it.
        }
      }
      await onOrderCreated(bundle);
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const showCodWarning =
    customerLookup && (customerLookup.isBlocked || customerLookup.codFailedCount >= 2);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-pos-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-stone-200 rounded-xl max-w-3xl w-full p-6 space-y-5 shadow-xl my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <h2 id="social-pos-title" className="text-lg font-semibold text-stone-900">
              {dict.backoffice.posModal.title}
            </h2>
            <p className="mt-1 text-xs text-secondary">
              {dict.backoffice.posModal.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick order modal"
            className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-4 py-2.5 text-xs font-medium"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pos-channel" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.backoffice.posModal.channel}
              </label>
              <select
                id="pos-channel"
                value={channel}
                onChange={(e) => handleChannelChange(e.target.value as OrderChannel)}
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg capitalize focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value={OrderChannel.Facebook}>Facebook</option>
                <option value={OrderChannel.Whatsapp}>WhatsApp</option>
                <option value={OrderChannel.Instagram}>Instagram</option>
                <option value={OrderChannel.Phone}>Phone</option>
                <option value={OrderChannel.Pos}>POS Counter</option>
              </select>
            </div>

            <div>
              <label htmlFor="pos-outlet" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.backoffice.posModal.outlet}
              </label>
              <select
                id="pos-outlet"
                value={outletId}
                disabled={visibleOutlets.length <= 1}
                onChange={(e) => {
                  setOutletId(e.target.value);
                  setLines([]);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg disabled:bg-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                {visibleOutlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {locale === 'bn' ? o.nameBn : o.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pos-phone" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.backoffice.posModal.lookupPhone}
              </label>
              <div className="flex gap-2">
                <input
                  id="pos-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01711998877"
                  className="flex-1 px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                <button
                  type="button"
                  onClick={() => void handleLookupCustomer()}
                  className="px-3 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {dict.backoffice.posModal.lookupBtn}
                </button>
              </div>
              {customerLookup !== undefined && (
                <p className="text-[11px] text-stone-600 mt-1">
                  {customerLookup
                    ? `${dict.backoffice.posModal.customerFound}: ${customerLookup.name} · COD fails: ${formatCount(customerLookup.codFailedCount)}`
                    : dict.backoffice.posModal.customerNew}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="pos-name" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.recipientName}
              </label>
              <input
                id="pos-name"
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Tasnim Akter"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>

          {showCodWarning && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{dict.backoffice.posModal.codBlockedWarning}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="pos-delivery" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.deliveryMethod}
              </label>
              <select
                id="pos-delivery"
                value={deliveryMethod}
                onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethod)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
              >
                <option value={DeliveryMethod.HomeDelivery}>{dict.checkout.homeDelivery}</option>
                <option value={DeliveryMethod.OutletPickup}>{dict.checkout.outletPickup}</option>
              </select>
            </div>
            <div>
              <label htmlFor="pos-division" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.division}
              </label>
              <select
                id="pos-division"
                value={division}
                onChange={(e) => {
                  const nextDiv = BD_DIVISIONS.find((d) => d.name === e.target.value) ?? BD_DIVISIONS[0];
                  setDivision(nextDiv.name);
                  setDistrict(nextDiv.districts[0].name);
                  setUpazila(nextDiv.districts[0].upazilas[0]);
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
              >
                {BD_DIVISIONS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pos-district" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.district}
              </label>
              <select
                id="pos-district"
                value={district}
                onChange={(e) => {
                  const nextDist =
                    selectedDivisionObj.districts.find((d) => d.name === e.target.value) ??
                    selectedDivisionObj.districts[0];
                  setDistrict(nextDist.name);
                  setUpazila(nextDist.upazilas[0]);
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
              >
                {selectedDivisionObj.districts.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pos-upazila" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.upazila}
              </label>
              <select
                id="pos-upazila"
                value={upazila}
                onChange={(e) => setUpazila(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
              >
                {selectedDistrictObj.upazilas.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pos-street" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.streetLine}
              </label>
              <input
                id="pos-street"
                type="text"
                value={streetLine}
                onChange={(e) => setStreetLine(e.target.value)}
                placeholder="House 14, Road 5, Dhanmondi"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div>
              <label htmlFor="pos-notes" className="block text-xs font-medium text-stone-700 mb-1">
                {dict.checkout.deliveryNotes}
              </label>
              <input
                id="pos-notes"
                type="text"
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="Messenger screenshot ref / gift pack"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>

          <div className="border border-stone-200 rounded-xl p-4 space-y-3 bg-stone-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-900">
                {dict.backoffice.posModal.addLineTitle}
              </p>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label={dict.backoffice.posModal.skuSearchPlaceholder}
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder={dict.backoffice.posModal.skuSearchPlaceholder}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 max-h-40 overflow-y-auto">
              {searchableVariants.map((entry) => (
                <div
                  key={entry.variant.id}
                  className="bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 truncate">
                      {entry.product?.nameEn}
                    </p>
                    <p className="text-[11px] text-stone-500 tabular-nums">
                      {entry.variant.colorName}/{entry.variant.size} · Stock:{' '}
                      {formatCount(entry.available)} · {formatPrice(entry.unitPrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddVariant(entry)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    {dict.backoffice.posModal.addItem}
                  </button>
                </div>
              ))}
            </div>

            {lines.length > 0 && (
              <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-100 text-xs tabular-nums">
                {lines.map((line) => (
                  <div key={line.variant.id} className="px-3 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900 truncate">{line.productName}</p>
                      <p className="text-[11px] text-stone-500">
                        {line.variant.colorName}/{line.variant.size} ·{' '}
                        <span className="font-mono">{line.variant.sku}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={Math.min(5, line.available)}
                        aria-label={`Quantity for ${line.variant.sku}`}
                        value={line.qty}
                        onChange={(e) => {
                          const nextQty = Math.max(
                            1,
                            Math.min(Number(e.target.value) || 1, Math.min(5, line.available)),
                          );
                          setLines((prev) =>
                            prev.map((l) =>
                              l.variant.id === line.variant.id ? { ...l, qty: nextQty } : l,
                            ),
                          );
                        }}
                        className="w-14 px-2 py-1 text-center border border-stone-300 rounded-md"
                      />
                      <span className="w-20 text-right font-semibold text-stone-900">
                        {formatPrice(calculateLineTotalPoisha(line.unitPricePoisha, line.qty))}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${line.variant.sku}`}
                        onClick={() =>
                          setLines((prev) => prev.filter((l) => l.variant.id !== line.variant.id))
                        }
                        className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-12 items-start">
            <div className="sm:col-span-7 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pos-payment" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.checkout.paymentMethod}
                  </label>
                  <select
                    id="pos-payment"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentProviderCode)}
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  >
                    <option value={PaymentProviderCode.Cod}>Cash / COD</option>
                    <option value={PaymentProviderCode.Bkash}>bKash</option>
                    <option value={PaymentProviderCode.SslCommerz}>SSLCommerz / Card</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pos-discount" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.posModal.staffDiscount}
                  </label>
                  <input
                    id="pos-discount"
                    type="number"
                    min={0}
                    max={100}
                    value={staffDiscountInput}
                    onChange={(e) => setStaffDiscountInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {dict.backoffice.posModal.discountCapHint.replace('{max}', String(roleMaxDiscount))}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={collectPaymentNow}
                  onChange={(e) => setCollectPaymentNow(e.target.checked)}
                  className="rounded border-stone-300 text-teal-700 focus:ring-teal-700"
                />
                <span>{dict.backoffice.posModal.collectNow}</span>
              </label>
            </div>

            <dl className="sm:col-span-5 bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.subtotal}</dt>
                <dd>{formatPrice(totals.subtotalPoisha)}</dd>
              </div>
              {totals.discountPoisha > 0 && (
                <div className="flex justify-between text-teal-700 font-medium">
                  <dt>{dict.cart.discount}</dt>
                  <dd>-{formatPrice(totals.discountPoisha)}</dd>
                </div>
              )}
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.vat}</dt>
                <dd>{formatPrice(totals.vatPoisha)}</dd>
              </div>
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.deliveryFee}</dt>
                <dd>{totals.deliveryFeePoisha === 0 ? dict.cart.freeDelivery : formatPrice(totals.deliveryFeePoisha)}</dd>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 border-t border-stone-200 pt-2">
                <dt>{dict.cart.grandTotal}</dt>
                <dd>{formatPrice(totals.grandTotalPoisha)}</dd>
              </div>
            </dl>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-stone-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="btn btn-primary"
            >
              {submitting ? 'Creating...' : dict.backoffice.posModal.submitOrder}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
