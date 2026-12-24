/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  MapPin,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { mockDbStore } from '../../services/mockDb';
import { repositories } from '../../services/repositories';
import type { ProductDetailAggregate } from '../../services/repositories/interfaces';
import type { Outlet } from '../../shared/types/domain';
import { CatalogSkeletonGrid, EmptyState, ProductImageFrame } from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
import { getCategoryPreviewImage, getDiscountPercent } from './productPreview';
import { resolveSizeAfterColorChange } from './variantLogic';
import {
  buildBatchWishlistCartAdditions,
  resolveWishlistProductSummary,
  sumWishlistEstimatedPoisha,
  type WishlistSelectionState,
} from './wishlistHelpers';
import { useWishlist } from './WishlistContext';

interface WishlistViewProps {
  onSelectProduct: (slug: string) => void;
  onBackToShop: () => void;
  onProceedToCheckout: () => void;
}

export function WishlistView({
  onSelectProduct,
  onBackToShop,
  onProceedToCheckout,
}: WishlistViewProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const {
    wishlistIds,
    lastClearedCount,
    toggleWishlist,
    clearWishlist,
    undoClearWishlist,
    dismissClearUndo,
  } = useWishlist();
  const {
    totalUnits,
    deliveryZoneId,
    pickupOutletId,
    addItem,
    addManyItems,
    setDeliveryZoneId,
    setPickupOutletId,
  } = useCart();

  const [aggregates, setAggregates] = useState<ProductDetailAggregate[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [selections, setSelections] = useState<Record<string, WishlistSelectionState>>({});
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      repositories.products.list({ page: 1, pageSize: 100 }),
      repositories.settings.listOutlets(),
      repositories.products.listCategories(),
    ])
      .then(async ([res, outletRows, categories]) => {
        if (cancelled) return;
        setOutlets(outletRows);
        const set = new Set(wishlistIds);
        const savedProducts = res.items.filter((p) => set.has(p.id));
        const orderedProducts = wishlistIds
          .map((id) => savedProducts.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));

        const categoryMap = new Map(categories.map((c) => [c.id, c]));
        const aggregates: ProductDetailAggregate[] = orderedProducts.map((p) => {
          const category =
            categoryMap.get(p.categoryId) ?? {
              id: p.categoryId,
              parentId: null,
              slug: p.categoryId,
              nameEn: p.nameEn,
              nameBn: p.nameBn,
              sortOrder: 0,
            };
          return {
            product: p,
            category,
            images: [],
            variants: [],
            inventory: [],
          };
        });
        const detailResults = await repositories.products.getBatch(
          orderedProducts.map((p) => p.id),
        );
        if (cancelled) return;
        setAggregates(detailResults);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wishlistIds]);

  const db = mockDbStore.getDb();
  const deliveryZones = db.deliveryZones;
  const activeZone = deliveryZones.find((z) => z.id === deliveryZoneId) ?? deliveryZones[0];
  const isPickup = activeZone?.code === 'OUTLET_PICKUP';
  const outletScope = isPickup ? pickupOutletId : undefined;

  const summaries = useMemo(
    () =>
      aggregates.map((agg) => ({
        agg,
        summary: resolveWishlistProductSummary(
          agg,
          selections[agg.product.id],
          outletScope,
        ),
      })),
    [aggregates, selections, outletScope],
  );

  const batchAdditions = useMemo(
    () => buildBatchWishlistCartAdditions(summaries.map((item) => item.summary)),
    [summaries],
  );

  const estimatedTotalPoisha = useMemo(
    () => sumWishlistEstimatedPoisha(summaries.map((item) => item.summary)),
    [summaries],
  );

  const estimatedDeliveryFeePoisha = useMemo(() => {
    if (!activeZone || batchAdditions.totalEstimatedPoisha === 0) return 0;
    if (
      activeZone.freeAbovePoisha !== null &&
      batchAdditions.totalEstimatedPoisha >= activeZone.freeAbovePoisha
    ) {
      return 0;
    }
    return activeZone.feePoisha;
  }, [activeZone, batchAdditions.totalEstimatedPoisha]);

  const handleColorChange = (agg: ProductDetailAggregate, nextColor: string) => {
    const prevSize = selections[agg.product.id]?.size ?? null;
    const nextSize = resolveSizeAfterColorChange(
      agg.variants,
      agg.inventory,
      nextColor,
      prevSize,
      outletScope,
    );
    const resolvedFallback =
      nextSize ??
      resolveWishlistProductSummary(
        agg,
        { colorName: nextColor, size: null },
        outletScope,
      ).selectedSizeOption?.size ??
      null;

    setSelections((prev) => ({
      ...prev,
      [agg.product.id]: { colorName: nextColor, size: resolvedFallback },
    }));
  };

  const handleSizeChange = (productId: string, colorName: string | null, nextSize: string) => {
    setSelections((prev) => ({
      ...prev,
      [productId]: { colorName, size: nextSize },
    }));
  };

  const handleMoveAllToBag = () => {
    if (batchAdditions.items.length === 0) return;
    addManyItems(batchAdditions.items, { openDrawer: true });
    setActionFeedback(
      dict.storefront.wishlistAllMovedBanner.replace(
        '{count}',
        formatCount(batchAdditions.items.length),
      ),
    );
  };

  const handleCheckoutAll = () => {
    if (batchAdditions.items.length === 0) return;
    addManyItems(batchAdditions.items, { openDrawer: false });
    onProceedToCheckout();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-4">
        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-2xl font-semibold text-stone-900">{dict.storefront.wishlistTitle}</h1>
            {!loading && aggregates.length > 0 && (
              <span className="text-sm text-stone-500 tabular-nums">
                · {formatCount(aggregates.length)} {locale === 'bn' ? 'টি পণ্য' : 'items'}
              </span>
            )}
          </div>
          <p className="text-sm text-stone-600">{dict.storefront.wishlistSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!loading && aggregates.length > 0 && (
            <>
              <button
                type="button"
                disabled={batchAdditions.items.length === 0}
                onClick={handleMoveAllToBag}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                {dict.actions.moveAllToBag}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearWishlist();
                  setActionFeedback(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-rose-300 hover:text-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {dict.actions.clearWishlist}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onBackToShop}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer px-1 py-2"
          >
            {dict.actions.continueShopping}
          </button>
        </div>
      </div>

      {lastClearedCount > 0 && (
        <div
          role="status"
          className="bg-stone-900 text-white px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span>
            {dict.storefront.wishlistClearedBanner.replace(
              '{count}',
              formatCount(lastClearedCount),
            )}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={undoClearWishlist}
              className="font-semibold text-teal-300 hover:text-teal-200 underline cursor-pointer"
            >
              {dict.actions.undo}
            </button>
            <button
              type="button"
              onClick={dismissClearUndo}
              aria-label="Dismiss cleared notice"
              className="text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {actionFeedback && (
        <div
          role="status"
          className="bg-teal-50 border border-teal-200 text-teal-900 px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 text-teal-700" />
            {actionFeedback}
          </span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            aria-label="Dismiss notification"
            className="text-teal-700 hover:text-teal-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading && <CatalogSkeletonGrid count={3} />}

      {!loading && summaries.length === 0 && (
        <EmptyState
          title={dict.storefront.wishlistEmptyTitle}
          body={dict.storefront.wishlistEmptyBody}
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
      )}

      {!loading && summaries.length > 0 && (
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-8 grid gap-6 sm:grid-cols-2">
            {summaries.map(({ agg, summary }) => {
              const { product } = agg;
              const name = locale === 'bn' ? product.nameBn : product.nameEn;
              const activeColorObj =
                summary.colors.find((c) => c.colorName === summary.selectedColor) ??
                summary.colors[0];
              const previewImage =
                activeColorObj?.images[0]?.url ?? getCategoryPreviewImage(product.categoryId);
              const discountPct = getDiscountPercent(
                product.basePricePoisha,
                product.discountPricePoisha,
              );
              const selectedSku = summary.selectedSizeOption?.variant.sku ?? null;

              return (
                <article
                  key={product.id}
                  className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product.slug)}
                    className="relative aspect-[4/3] bg-stone-100 block w-full cursor-pointer"
                  >
                    <ProductImageFrame
                      src={previewImage}
                      alt={name}
                      colorHex={activeColorObj?.colorHex}
                    />
                    {discountPct !== null && (
                      <span className="absolute top-3 left-3 bg-amber-600 text-white text-[11px] font-semibold px-2 py-0.5 rounded">
                        -{formatCount(discountPct)}%
                      </span>
                    )}
                  </button>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product.slug)}
                        className="text-left space-y-1 w-full cursor-pointer"
                      >
                        <p className="text-xs text-stone-500">
                          {product.brand} · {product.fabric} ·{' '}
                          <span
                            className={
                              summary.inStock
                                ? 'font-medium text-teal-700'
                                : 'font-medium text-rose-700'
                            }
                          >
                            {summary.inStock
                              ? `${formatCount(summary.totalAvailable)} ${dict.storefront.inStock}`
                              : dict.storefront.outOfStock}
                          </span>
                        </p>
                        <h2 className="text-base font-semibold text-stone-900 leading-snug">
                          {name}
                        </h2>
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-sm font-semibold text-teal-700">
                            {formatPrice(summary.unitPricePoisha)}
                          </span>
                          {product.discountPricePoisha !== null && (
                            <span className="text-xs text-stone-400 line-through">
                              {formatPrice(product.basePricePoisha)}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div className="space-y-1">
                          <label
                            htmlFor={`wl-color-${product.id}`}
                            className="block text-[11px] font-medium text-stone-600"
                          >
                            {dict.pdp.colorLabel}
                          </label>
                          <select
                            id={`wl-color-${product.id}`}
                            value={summary.selectedColor ?? ''}
                            onChange={(e) => handleColorChange(agg, e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                          >
                            {summary.colors.map((c) => (
                              <option key={c.colorName} value={c.colorName}>
                                {c.colorName}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`wl-size-${product.id}`}
                            className="block text-[11px] font-medium text-stone-600"
                          >
                            {dict.pdp.sizeLabel}
                          </label>
                          <select
                            id={`wl-size-${product.id}`}
                            value={summary.selectedSizeOption?.size ?? ''}
                            disabled={summary.sizesForColor.length === 0}
                            onChange={(e) =>
                              handleSizeChange(product.id, summary.selectedColor, e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 disabled:bg-stone-100"
                          >
                            {summary.sizesForColor.length === 0 && (
                              <option value="">—</option>
                            )}
                            {summary.sizesForColor.map((sz) => (
                              <option
                                key={sz.variant.id}
                                value={sz.size}
                                disabled={!sz.inStock}
                              >
                                {sz.size}
                                {!sz.inStock ? ` (${dict.storefront.outOfStock})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-stone-100">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!selectedSku}
                          onClick={() => {
                            if (!selectedSku) return;
                            addItem(selectedSku, 1, { openDrawer: true });
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-teal-700 hover:text-teal-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          {dict.actions.addToBag}
                        </button>

                        <button
                          type="button"
                          disabled={!selectedSku}
                          onClick={() => {
                            if (!selectedSku) return;
                            addItem(selectedSku, 1, { openDrawer: false });
                            onProceedToCheckout();
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                        >
                          <span>{dict.actions.buyNow}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product.slug)}
                          className="font-medium text-stone-600 hover:text-teal-700 cursor-pointer"
                        >
                          {locale === 'bn' ? 'বিস্তারিত ও আউটলেট স্টক' : 'View Outlet Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWishlist(product.id)}
                          aria-label={`${dict.storefront.removeFromWishlist}: ${name}`}
                          className="inline-flex items-center gap-1 text-stone-500 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {dict.actions.remove}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <aside className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-5 lg:sticky lg:top-24">
            <div className="space-y-1 border-b border-stone-200 pb-3">
              <h2 className="text-base font-semibold text-stone-900">
                {dict.storefront.wishlistSummaryTitle}
              </h2>
              <p className="text-xs text-stone-500">
                {locale === 'bn'
                  ? 'ডেলিভারি বা পিকআপ বেছে নিয়ে সরাসরি চেকআউটে যান।'
                  : 'Set delivery or branch pickup preference before heading to checkout.'}
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="wishlist-delivery-zone"
                  className="flex items-center gap-1.5 text-xs font-medium text-stone-700"
                >
                  <Truck className="w-3.5 h-3.5 text-teal-700" />
                  {dict.cart.deliveryZone}
                </label>
                <select
                  id="wishlist-delivery-zone"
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

              {isPickup && outlets.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="wishlist-pickup-outlet"
                    className="flex items-center gap-1.5 text-xs font-medium text-stone-700"
                  >
                    <MapPin className="w-3.5 h-3.5 text-teal-700" />
                    {dict.cart.pickupOutlet}
                  </label>
                  <select
                    id="wishlist-pickup-outlet"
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
                </div>
              )}
            </div>

            <dl className="space-y-2 text-xs tabular-nums border-t border-stone-200 pt-4">
              <div className="flex justify-between text-stone-600">
                <dt>{dict.storefront.wishlistEstimatedValue}</dt>
                <dd className="font-semibold text-stone-900">
                  {formatPrice(estimatedTotalPoisha)}
                </dd>
              </div>
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.deliveryFee}</dt>
                <dd>
                  {estimatedDeliveryFeePoisha === 0
                    ? dict.cart.freeDelivery
                    : formatPrice(estimatedDeliveryFeePoisha)}
                </dd>
              </div>
              <div className="flex justify-between text-stone-600">
                <dt>{locale === 'bn' ? 'স্টকে উপলব্ধ' : 'Ready to order'}</dt>
                <dd className="font-semibold text-teal-700">
                  {formatCount(batchAdditions.items.length)} / {formatCount(summaries.length)}
                </dd>
              </div>
            </dl>

            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 flex items-start gap-2.5 text-xs text-stone-600">
              <CreditCard className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{dict.storefront.wishlistPaymentNote}</span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={batchAdditions.items.length === 0}
                onClick={handleCheckoutAll}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <span>{dict.storefront.wishlistBuyAllAndPay}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {totalUnits > 0 && (
                <button
                  type="button"
                  onClick={onProceedToCheckout}
                  className="w-full py-2 px-4 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-teal-700 hover:text-teal-700 rounded-lg transition-colors cursor-pointer"
                >
                  {dict.actions.proceedCheckout} ({formatCount(totalUnits)})
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
