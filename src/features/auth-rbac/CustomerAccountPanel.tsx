/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Award, MapPin, Package, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { BD_DIVISIONS } from '../../mocks/data/bdLocations';
import { repositories } from '../../services/repositories';
import type {
  AuthContext,
  CustomerAddress,
  LoyaltyAccount,
  Order,
  ReturnRequest,
  ReturnRequestType,
} from '../../shared/types/domain';
import { useCart } from '../cart/CartContext';
import { deriveLoyaltyTier } from '../catalog/seoAndGrowthHelpers';
import { getReturnStatusLabel, getReturnTypeLabel } from '../returns/returnLabels';
import { ACTIVE_RETURN_STATUSES } from '../returns/returnWorkflow';

interface CustomerAccountPanelProps {
  session: AuthContext;
  onTrackOrder: (orderNumber: string, phone: string) => void;
}

function extractErrorMessage(err: unknown): string {
  return err instanceof Error
    ? err.message.replace(/^API \d+:\s*/, '')
    : 'Something went wrong. Please try again.';
}

export function CustomerAccountPanel({ session, onTrackOrder }: CustomerAccountPanelProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { addManyItems } = useCart();

  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addingAddress, setAddingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);

  const [label, setLabel] = useState('Office');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Banani');
  const [streetLine, setStreetLine] = useState('');

  const [loyalty, setLoyalty] = useState<LoyaltyAccount>({ points: 0, entries: [] });
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [returnFormOrderId, setReturnFormOrderId] = useState<string | null>(null);
  const [returnType, setReturnType] = useState<ReturnRequestType>('RETURN');
  const [returnReason, setReturnReason] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnNotice, setReturnNotice] = useState<string | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      repositories.customers.listAddresses(session),
      repositories.orders.list(session),
      repositories.customers.getLoyalty(session),
      repositories.returns.list(session),
    ]).then(([addrResult, orderResult, loyaltyResult, returnsResult]) => {
      if (cancelled) return;
      if (addrResult.status === 'fulfilled') setAddresses(addrResult.value);
      if (orderResult.status === 'fulfilled') setOrders(orderResult.value);
      if (loyaltyResult.status === 'fulfilled') setLoyalty(loyaltyResult.value);
      if (returnsResult.status === 'fulfilled') setReturnRequests(returnsResult.value);
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const tierInfo = deriveLoyaltyTier(loyalty.points);
  const activeReturnOrderIds = new Set(
    returnRequests
      .filter((r) => ACTIVE_RETURN_STATUSES.includes(r.status))
      .map((r) => r.orderId),
  );

  const startReturnRequest = (order: Order) => {
    setReturnFormOrderId(order.id);
    setReturnType('RETURN');
    setReturnReason('');
    setReturnError(null);
    setReturnNotice(null);
  };

  const handleCreateReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnFormOrderId) return;
    if (returnReason.trim().length < 3) {
      setReturnError(
        locale === 'bn'
          ? 'কারণটি অন্তত ৩ অক্ষরে লিখুন।'
          : 'Please describe the reason in at least 3 characters.',
      );
      return;
    }
    setReturnBusy(true);
    setReturnError(null);
    setReturnNotice(null);
    try {
      const created = await repositories.returns.create(session, {
        orderId: returnFormOrderId,
        reason: returnReason.trim(),
        requestType: returnType,
      });
      setReturnRequests((prev) => [created, ...prev]);
      setReturnFormOrderId(null);
      setReturnReason('');
      setReturnType('RETURN');
      setReturnNotice(
        locale === 'bn'
          ? 'আপনার রিটার্ন / এক্সচেঞ্জ অনুরোধ জমা হয়েছে।'
          : 'Your return / exchange request has been submitted.',
      );
    } catch (err) {
      setReturnError(extractErrorMessage(err));
    } finally {
      setReturnBusy(false);
    }
  };

  const currentDiv = BD_DIVISIONS.find((d) => d.name === division) ?? BD_DIVISIONS[0];
  const currentDist =
    currentDiv.districts.find((d) => d.name === district) ?? currentDiv.districts[0];

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!streetLine.trim()) return;
    setSavingAddress(true);
    setAddressError(null);
    try {
      const nextAddr = await repositories.customers.createAddress(session, {
        label: label.trim() || 'Home',
        division,
        district,
        upazila,
        streetLine: streetLine.trim(),
        isDefault: addresses.length === 0,
      });
      setAddresses((prev) => [...prev, nextAddr]);
      setStreetLine('');
      setAddingAddress(false);
    } catch (err) {
      setAddressError(extractErrorMessage(err));
    } finally {
      setSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    setAddressError(null);
    try {
      await repositories.customers.deleteAddress(session, addressId);
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
    } catch (err) {
      setAddressError(extractErrorMessage(err));
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-start">
      <section className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-teal-700" />
            {locale === 'bn' ? 'সংরক্ষিত ঠিকানাসমূহ' : 'Saved Delivery Addresses'}
          </h2>
          <button
            type="button"
            onClick={() => {
              setAddingAddress((v) => !v);
              setAddressError(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {locale === 'bn' ? 'নতুন ঠিকানা' : 'Add Address'}
          </button>
        </div>

        {addressError && (
          <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {addressError}
          </p>
        )}

        {addingAddress && (
          <form
            onSubmit={handleAddAddress}
            className="bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-3"
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="addr-label" className="block text-[11px] font-medium text-stone-600">
                  {locale === 'bn' ? 'লেবেল' : 'Label'}
                </label>
                <input
                  id="addr-label"
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="addr-div" className="block text-[11px] font-medium text-stone-600">
                  {dict.checkout.division}
                </label>
                <select
                  id="addr-div"
                  value={division}
                  onChange={(e) => {
                    const nextDiv = BD_DIVISIONS.find((d) => d.name === e.target.value) ?? BD_DIVISIONS[0];
                    const firstDist = nextDiv.districts[0];
                    setDivision(nextDiv.name);
                    setDistrict(firstDist.name);
                    setUpazila(firstDist.upazilas[0] ?? '');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                >
                  {BD_DIVISIONS.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="addr-dist" className="block text-[11px] font-medium text-stone-600">
                  {dict.checkout.district}
                </label>
                <select
                  id="addr-dist"
                  value={district}
                  onChange={(e) => {
                    const nextDist =
                      currentDiv.districts.find((d) => d.name === e.target.value) ??
                      currentDiv.districts[0];
                    setDistrict(nextDist.name);
                    setUpazila(nextDist.upazilas[0] ?? '');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                >
                  {currentDiv.districts.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="addr-upz" className="block text-[11px] font-medium text-stone-600">
                  {dict.checkout.upazila}
                </label>
                <select
                  id="addr-upz"
                  value={upazila}
                  onChange={(e) => setUpazila(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                >
                  {currentDist.upazilas.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="addr-street" className="block text-[11px] font-medium text-stone-600">
                {dict.checkout.streetLine}
              </label>
              <input
                id="addr-street"
                type="text"
                required
                value={streetLine}
                onChange={(e) => setStreetLine(e.target.value)}
                placeholder="Road 11, Block F, Banani"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingAddress(false)}
                className="px-3 py-1.5 text-xs text-stone-600 cursor-pointer"
              >
                {locale === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={savingAddress}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {savingAddress
                  ? locale === 'bn'
                    ? 'সংরক্ষণ হচ্ছে…'
                    : 'Saving…'
                  : locale === 'bn'
                    ? 'সংরক্ষণ করুন'
                    : 'Save Address'}
              </button>
            </div>
          </form>
        )}

        {addresses.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn' ? 'কোনো ঠিকানা সংরক্ষিত নেই।' : 'No saved addresses yet.'}
          </p>
        ) : (
          <ul className="space-y-2.5 text-xs">
            {addresses.map((addr) => (
              <li
                key={addr.id}
                className="border border-stone-200 rounded-lg p-3 bg-stone-50 space-y-0.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-stone-900">
                    {addr.label}{' '}
                    {addr.isDefault && (
                      <span className="font-normal text-teal-700">
                        · {locale === 'bn' ? 'ডিফল্ট' : 'Default'}
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddress(addr.id)}
                    aria-label={`Delete ${addr.label} address`}
                    className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-stone-600">{addr.streetLine}</p>
                <p className="text-stone-500">
                  {addr.upazila}, {addr.district}, {addr.division}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-5">
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 text-teal-700 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-teal-950">
                  {locale === 'bn'
                    ? `আলপনা রিওয়ার্ডস · ${tierInfo.tier}`
                    : `Alpona Rewards · ${tierInfo.tier} Tier`}
                </p>
                <p className="text-[11px] text-teal-800">
                  {locale === 'bn'
                    ? 'প্রতি ৳১০০ পরিশোধিত অর্ডারে ১ পয়েন্ট'
                    : '1 point earned per ৳100 paid order'}
                </p>
              </div>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-lg font-semibold text-teal-900 leading-none">
                {formatCount(loyalty.points)} pts
              </p>
              {tierInfo.nextTierPoints !== null && (
                <p className="text-[11px] text-teal-700 mt-0.5">
                  {formatCount(Math.max(0, tierInfo.nextTierPoints - loyalty.points))}{' '}
                  {locale === 'bn' ? 'পরবর্তী ধাপের বাকি' : 'to next tier'}
                </p>
              )}
            </div>
          </div>
          {loyalty.entries.length > 0 && (
            <ul className="divide-y divide-teal-200/60 border-t border-teal-200/60 pt-1.5 text-[11px] text-teal-900">
              {loyalty.entries
                .slice(-5)
                .reverse()
                .map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 py-1">
                    <span>
                      {entry.reason === 'ORDER_PAID'
                        ? locale === 'bn'
                          ? 'অর্ডার পেমেন্ট'
                          : 'Order payment'
                        : entry.reason === 'ORDER_REFUNDED'
                          ? locale === 'bn'
                            ? 'রিফান্ড সমন্বয়'
                            : 'Refund adjustment'
                          : entry.reason}
                      <span className="text-teal-700/80">
                        {' · '}
                        {new Date(entry.createdAt).toLocaleDateString(
                          locale === 'bn' ? 'bn-BD' : 'en-GB',
                        )}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">
                      {entry.points > 0 ? '+' : ''}
                      {formatCount(entry.points)}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>

        <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
          <Package className="w-4 h-4 text-teal-700" />
          {dict.tracking.yourRecentOrders} ({formatCount(Math.min(orders.length, 8))})
        </h2>

        {orders.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn' ? 'আপনার এখনো কোনো অর্ডার নেই।' : 'No previous orders yet.'}
          </p>
        ) : (
          <div className="divide-y divide-stone-100">
            {orders.slice(0, 8).map((ord) => (
              <div key={ord.id} className="py-3 first:pt-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-mono font-semibold text-teal-700">{ord.orderNumber}</p>
                    <p className="text-xs text-stone-600 tabular-nums">
                      {formatPrice(ord.grandTotalPoisha)} · {ord.fulfillmentStatus} · {ord.paymentStatus}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.fulfillmentStatus === 'delivered' && !activeReturnOrderIds.has(ord.id) && (
                      <button
                        type="button"
                        onClick={() => startReturnRequest(ord)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-teal-700 hover:text-teal-700 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {locale === 'bn' ? 'রিটার্ন / এক্সচেঞ্জ' : 'Return / Exchange'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        addManyItems(
                          ord.items.map((item) => ({ variantSku: item.sku, qty: item.qty })),
                          { openDrawer: true },
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-teal-700 hover:text-teal-700 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {dict.actions.buyAgain}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTrackOrder(ord.orderNumber, ord.shippingAddress.phone)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      {dict.actions.trackOrderBtn}
                    </button>
                  </div>
                </div>

                {returnFormOrderId === ord.id && (
                  <form
                    onSubmit={handleCreateReturn}
                    className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2.5"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="space-y-1">
                        <label
                          htmlFor={`return-type-${ord.id}`}
                          className="block text-[11px] font-medium text-stone-600"
                        >
                          {locale === 'bn' ? 'অনুরোধের ধরন' : 'Request type'}
                        </label>
                        <select
                          id={`return-type-${ord.id}`}
                          value={returnType}
                          onChange={(e) => setReturnType(e.target.value as ReturnRequestType)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                        >
                          <option value="RETURN">{getReturnTypeLabel('RETURN', locale)}</option>
                          <option value="EXCHANGE">{getReturnTypeLabel('EXCHANGE', locale)}</option>
                        </select>
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label
                          htmlFor={`return-reason-${ord.id}`}
                          className="block text-[11px] font-medium text-stone-600"
                        >
                          {locale === 'bn' ? 'কারণ লিখুন' : 'Reason'}
                        </label>
                        <textarea
                          id={`return-reason-${ord.id}`}
                          required
                          rows={2}
                          maxLength={1000}
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          placeholder={
                            locale === 'bn'
                              ? 'সাইজ মেলেনি / কাপড়ে সমস্যা…'
                              : 'Size did not fit / fabric issue…'
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>
                    {returnError && (
                      <p role="alert" className="text-[11px] text-rose-700">
                        {returnError}
                      </p>
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReturnFormOrderId(null);
                          setReturnError(null);
                        }}
                        className="px-3 py-1.5 text-xs text-stone-600 cursor-pointer"
                      >
                        {locale === 'bn' ? 'বাতিল' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        disabled={returnBusy}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {returnBusy
                          ? locale === 'bn'
                            ? 'জমা হচ্ছে…'
                            : 'Submitting…'
                          : locale === 'bn'
                            ? 'অনুরোধ জমা দিন'
                            : 'Submit Request'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-stone-200 pt-4 space-y-3">
          <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-teal-700" />
            {locale === 'bn' ? 'আমার রিটার্ন ও এক্সচেঞ্জ' : 'My Returns & Exchanges'} (
            {formatCount(returnRequests.length)})
          </h2>
          {returnNotice && (
            <p
              role="status"
              className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2"
            >
              {returnNotice}
            </p>
          )}
          {returnRequests.length === 0 ? (
            <p className="text-xs text-stone-500">
              {locale === 'bn'
                ? 'এখনো কোনো রিটার্ন বা এক্সচেঞ্জ অনুরোধ নেই।'
                : 'No return or exchange requests yet.'}
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {returnRequests.map((req) => (
                <li key={req.id} className="border border-stone-200 rounded-lg p-3 bg-stone-50 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-teal-700">
                      {req.orderNumber ?? req.orderId}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-700">
                        {getReturnTypeLabel(req.type, locale)}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          req.status === 'REFUNDED' || req.status === 'EXCHANGED'
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : req.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : req.status === 'CANCELLED'
                                ? 'bg-stone-100 text-stone-600 border-stone-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {getReturnStatusLabel(req.status, locale)}
                      </span>
                    </span>
                  </div>
                  <p className="text-stone-700 leading-relaxed">{req.reason}</p>
                  {req.adminNotes && (
                    <p className="text-[11px] text-stone-500">
                      {locale === 'bn' ? 'দোকানের নোট:' : 'Store note:'} {req.adminNotes}
                    </p>
                  )}
                  <p className="text-[11px] text-stone-400">
                    {new Date(req.createdAt).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-GB')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
