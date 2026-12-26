/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Heart, Minus, Plus, ShoppingBag, Tag, Trash2, Truck, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { useWishlist } from '../catalog/WishlistContext';
import { computeFreeDeliveryProgress } from './shippingProgress';
import { useCart } from './CartContext';

interface CartDrawerProps {
  onProceedToCheckout: () => void;
}

export function CartDrawer({ onProceedToCheckout }: CartDrawerProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const {
    items,
    totalUnits,
    couponCode,
    deliveryZoneId,
    pickupOutletId,
    drawerOpen,
    validation,
    outlets,
    deliveryZones,
    isPickup,
    setDrawerOpen,
    updateQty,
    removeItem,
    applyCoupon,
    setDeliveryZoneId,
    setPickupOutletId,
    revalidate,
  } = useCart();
  const { addToWishlist } = useWishlist();

  const [couponInput, setCouponInput] = useState(couponCode ?? '');

  useEffect(() => {
    setCouponInput(couponCode ?? '');
  }, [couponCode]);

  useEffect(() => {
    if (!drawerOpen) return;
    revalidate();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, revalidate, setDrawerOpen]);

  if (!drawerOpen) return null;

  const activeZone = deliveryZones.find((z) => z.id === deliveryZoneId);
  const freeProgress = computeFreeDeliveryProgress(validation.subtotalPoisha, activeZone);

  const handleCouponSubmit = (e: FormEvent) => {
    e.preventDefault();
    applyCoupon(couponInput.trim() || null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={() => setDrawerOpen(false)}
    >
      <div
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-stone-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-teal-700" />
            <div>
              <h2 id="cart-drawer-title" className="text-base font-semibold text-stone-900">
                {dict.cart.title} ({formatCount(totalUnits)})
              </h2>
              <p className="text-[11px] text-stone-500">{dict.cart.revalidatedHint}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close bag"
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {validation.hasIssues && (
            <div
              role="alert"
              className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{validation.error ?? dict.cart.stockWarning}</span>
            </div>
          )}

          {items.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <h3 className="text-base font-semibold text-stone-900">{dict.cart.emptyTitle}</h3>
              <p className="text-xs text-stone-500 max-w-xs mx-auto">{dict.cart.emptyBody}</p>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {dict.actions.continueShopping}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-stone-200">
              {validation.lines.map((line) => {
                const lineName = locale === 'bn' ? line.productNameBn : line.productNameEn;
                return (
                  <li key={line.variantSku} className="py-4 first:pt-0 space-y-2.5">
                    <div className="flex gap-3">
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                        <ProductImageFrame
                          src={line.imageUrl}
                          alt={lineName}
                          colorHex={line.colorHex}
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-stone-900 truncate">
                            {lineName}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                addToWishlist(line.productId);
                                removeItem(line.variantSku, lineName);
                              }}
                              aria-label={`${dict.actions.saveForLater}: ${lineName}`}
                              title={dict.actions.saveForLater}
                              className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Heart className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeItem(line.variantSku, lineName)}
                              aria-label={`Remove ${lineName}`}
                              className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="text-xs text-stone-500">
                          {line.colorName} · {line.size} ·{' '}
                          <span className="font-mono">{line.variantSku}</span>
                        </p>

                        <div className="flex items-center justify-between pt-1">
                          <div className="inline-flex items-center border border-stone-300 rounded-md">
                            <button
                              type="button"
                              onClick={() => updateQty(line.variantSku, line.requestedQty - 1)}
                              aria-label={`Decrease ${lineName} quantity`}
                              className="p-1.5 text-stone-600 hover:bg-stone-50 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center text-xs font-semibold tabular-nums">
                              {formatCount(line.requestedQty)}
                            </span>
                            <button
                              type="button"
                              disabled={
                                line.issue === 'out_of_stock' ||
                                line.issue === 'missing' ||
                                line.requestedQty >= line.maxAllowedQty
                              }
                              onClick={() => updateQty(line.variantSku, line.requestedQty + 1)}
                              aria-label={`Increase ${lineName} quantity`}
                              className="p-1.5 text-stone-600 hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <span className="text-sm font-semibold text-stone-900 tabular-nums">
                            {formatPrice(line.lineTotalPoisha)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {line.issue !== 'ok' && line.issueMessage && (
                      <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5 text-[11px] text-rose-800">
                        <span>{line.issueMessage}</span>
                        {line.issue === 'qty_reduced' && line.maxAllowedQty > 0 && (
                          <button
                            type="button"
                            onClick={() => updateQty(line.variantSku, line.maxAllowedQty)}
                            className="font-semibold underline shrink-0 cursor-pointer"
                          >
                            {dict.cart.adjustToMax.replace(
                              '{max}',
                              formatCount(line.maxAllowedQty),
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {items.length > 0 && (
            <div className="space-y-4 border-t border-stone-200 pt-4">
              <form onSubmit={handleCouponSubmit} className="space-y-1.5">
                <label htmlFor="cart-coupon-input" className="block text-xs font-medium text-stone-700">
                  {locale === 'bn' ? 'প্রোমো কোড' : 'Promo / Coupon Code'}
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="cart-coupon-input"
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder={dict.cart.couponPlaceholder}
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-stone-300 rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                  <button
                    type="submit"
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
                {!couponCode && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-stone-500">
                    <span>{locale === 'bn' ? 'প্রযোজ্য কোড:' : 'Available codes:'}</span>
                    {['EID15', 'DHAKA100'].map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          setCouponInput(code);
                          applyCoupon(code);
                        }}
                        className="font-mono font-medium text-teal-700 hover:text-teal-800 underline cursor-pointer"
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                )}
              </form>

              {freeProgress.hasThreshold && (
                <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-stone-700">
                    <Truck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span className={freeProgress.unlocked ? 'font-semibold text-teal-700' : ''}>
                      {freeProgress.unlocked
                        ? dict.cart.freeDeliveryUnlocked
                        : dict.cart.freeDeliveryRemaining.replace(
                            '{amount}',
                            formatPrice(freeProgress.remainingPoisha),
                          )}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-stone-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 transition-all duration-300"
                      style={{ width: `${freeProgress.progressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="cart-delivery-zone" className="block text-xs font-medium text-stone-700">
                  {dict.cart.deliveryZone}
                </label>
                <select
                  id="cart-delivery-zone"
                  value={deliveryZoneId}
                  onChange={(e) => setDeliveryZoneId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {deliveryZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {locale === 'bn' ? zone.nameBn : zone.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                  <label htmlFor="cart-pickup-outlet" className="block text-xs font-medium text-stone-700">
                    {isPickup
                      ? dict.cart.pickupOutlet
                      : locale === 'bn'
                        ? 'স্টক ও অর্ডার আউটলেট'
                        : 'Stock & fulfillment outlet'}
                  </label>
                  <select
                    id="cart-pickup-outlet"
                    value={pickupOutletId}
                    onChange={(e) => setPickupOutletId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  >
                    {outlets.map((out) => (
                      <option key={out.id} value={out.id}>
                        {locale === 'bn' ? out.nameBn : out.nameEn}
                      </option>
                    ))}
                  </select>
                  {!isPickup && (
                    <p className="text-[11px] text-stone-500">
                      {locale === 'bn'
                        ? 'এই আউটলেট থেকে আপনার পণ্যের স্টক যাচাই হবে।'
                        : 'Stock availability and order fulfillment will be checked at this outlet.'}
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-stone-200 bg-stone-50 px-5 py-4 space-y-3">
            <dl className="space-y-1.5 text-xs tabular-nums">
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
              <div className="flex justify-between text-sm font-semibold text-stone-900 border-t border-stone-200 pt-2">
                <dt>{dict.cart.grandTotal}</dt>
                <dd>{formatPrice(validation.grandTotalPoisha)}</dd>
              </div>
            </dl>

            <button
              type="button"
              disabled={validation.hasIssues || items.length === 0}
              onClick={() => {
                setDrawerOpen(false);
                onProceedToCheckout();
              }}
              className="w-full py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {dict.actions.proceedCheckout}
            </button>
            <p className="text-[11px] text-center text-stone-500">
              {locale === 'bn'
                ? 'বিকাশ, SSLCommerz (কার্ড/নগদ) ও ক্যাশ অন ডেলিভারি'
                : 'Pay with bKash, SSLCommerz, or Cash on Delivery'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
