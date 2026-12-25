/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Award, MapPin, Package, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { BD_DIVISIONS } from '../../mocks/data/bdLocations';
import { repositories } from '../../services/repositories';
import type { AuthContext, CustomerAddress, Order } from '../../shared/types/domain';
import { useCart } from '../cart/CartContext';
import { computeLoyaltyPoints } from '../catalog/seoAndGrowthHelpers';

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

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      repositories.customers.listAddresses(session),
      repositories.orders.list(session),
    ]).then(([addrResult, orderResult]) => {
      if (cancelled) return;
      if (addrResult.status === 'fulfilled') setAddresses(addrResult.value);
      if (orderResult.status === 'fulfilled') setOrders(orderResult.value);
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const loyalty = computeLoyaltyPoints(orders);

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
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-teal-700 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-teal-950">
                {locale === 'bn'
                  ? `আলপনা রিওয়ার্ডস · ${loyalty.tier}`
                  : `Alpona Rewards · ${loyalty.tier} Tier`}
              </p>
              <p className="text-[11px] text-teal-800">
                {locale === 'bn'
                  ? 'প্রতি ৳১০০ পরিশোধিত অর্ডারে ১ পয়েন্ট'
                  : '1 point earned per ৳100 paid order'}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p className="text-lg font-semibold text-teal-900 leading-none">
              {formatCount(loyalty.points)} pts
            </p>
            {loyalty.nextTierPoints !== null && (
              <p className="text-[11px] text-teal-700 mt-0.5">
                {formatCount(Math.max(0, loyalty.nextTierPoints - loyalty.points))}{' '}
                {locale === 'bn' ? 'পরবর্তী ধাপের বাকি' : 'to next tier'}
              </p>
            )}
          </div>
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
              <div
                key={ord.id}
                className="py-3 first:pt-0 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-mono font-semibold text-teal-700">{ord.orderNumber}</p>
                  <p className="text-xs text-stone-600 tabular-nums">
                    {formatPrice(ord.grandTotalPoisha)} · {ord.fulfillmentStatus} · {ord.paymentStatus}
                  </p>
                </div>

                <div className="flex items-center gap-2">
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
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
