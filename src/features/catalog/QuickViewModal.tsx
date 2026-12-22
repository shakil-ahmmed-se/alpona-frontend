/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { ProductDetailAggregate } from '../../services/repositories/interfaces';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { useCart } from '../cart/CartContext';
import { getCategoryPreviewImage } from './productPreview';
import {
  getColorOptions,
  getEffectiveVariantPricePoisha,
  getMaxOrderableQty,
  getSizeOptionsForColor,
  resolveSizeAfterColorChange,
} from './variantLogic';

interface QuickViewModalProps {
  slug: string | null;
  onClose: () => void;
  onOpenFullProduct: (slug: string) => void;
  onProceedToCheckout: () => void;
}

export function QuickViewModal({
  slug,
  onClose,
  onOpenFullProduct,
  onProceedToCheckout,
}: QuickViewModalProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const { addItem } = useCart();

  const [detail, setDetail] = useState<ProductDetailAggregate | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!slug) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void repositories.products
      .getBySlug(slug)
      .then((agg) => {
        if (cancelled) return;
        setDetail(agg);
        if (agg) {
          const colors = getColorOptions(agg.variants, agg.images, agg.inventory);
          const firstColor =
            colors.find((c) => c.totalAvailable > 0)?.colorName ?? colors[0]?.colorName ?? null;
          const sizes = firstColor
            ? getSizeOptionsForColor(agg.variants, agg.inventory, firstColor)
            : [];
          const firstSize = sizes.find((s) => s.inStock)?.size ?? null;
          setSelectedColor(firstColor);
          setSelectedSize(firstSize);
          setQty(1);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slug, onClose]);

  const colorOptions = useMemo(() => {
    if (!detail) return [];
    return getColorOptions(detail.variants, detail.images, detail.inventory);
  }, [detail]);

  const activeColor = useMemo(
    () => colorOptions.find((c) => c.colorName === selectedColor) ?? colorOptions[0] ?? null,
    [colorOptions, selectedColor],
  );

  const sizeOptions = useMemo(() => {
    if (!detail || !selectedColor) return [];
    return getSizeOptionsForColor(detail.variants, detail.inventory, selectedColor);
  }, [detail, selectedColor]);

  const selectedSizeOption = useMemo(
    () => sizeOptions.find((s) => s.size === selectedSize && s.inStock) ?? null,
    [sizeOptions, selectedSize],
  );

  if (!slug) return null;

  const handleSelectColor = (colorName: string) => {
    if (!detail) return;
    const kept = resolveSizeAfterColorChange(
      detail.variants,
      detail.inventory,
      colorName,
      selectedSize,
    );
    const nextSizes = getSizeOptionsForColor(detail.variants, detail.inventory, colorName);
    setSelectedColor(colorName);
    setSelectedSize(kept ?? nextSizes.find((s) => s.inStock)?.size ?? null);
    setQty(1);
  };

  const displayPricePoisha = detail
    ? getEffectiveVariantPricePoisha(detail.product, selectedSizeOption?.variant ?? null)
    : 0;
  const available = selectedSizeOption?.available ?? 0;
  const maxQty = getMaxOrderableQty(available, 5);
  const canOrder = Boolean(selectedSizeOption && available > 0);
  const previewUrl =
    activeColor?.images[0]?.url ??
    (detail ? getCategoryPreviewImage(detail.product.categoryId) : '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-stone-200 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <h2 id="quick-view-title" className="text-sm font-semibold text-stone-900">
            {dict.actions.quickView}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading || !detail ? (
          <div className="p-6 grid gap-6 sm:grid-cols-2" aria-busy="true">
            <div className="aspect-[4/3] bg-stone-200 rounded-xl animate-pulse" />
            <div className="space-y-3">
              <div className="h-6 w-3/4 bg-stone-200 rounded animate-pulse" />
              <div className="h-5 w-1/3 bg-stone-200 rounded animate-pulse" />
              <div className="h-24 w-full bg-stone-200 rounded animate-pulse" />
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-6 grid gap-6 sm:grid-cols-12 items-start">
            <div className="sm:col-span-5 space-y-2.5">
              <div className="aspect-[4/3] bg-stone-100 border border-stone-200 rounded-xl overflow-hidden">
                <ProductImageFrame
                  src={previewUrl}
                  alt={locale === 'bn' ? detail.product.nameBn : detail.product.nameEn}
                  colorHex={activeColor?.colorHex}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = detail.product.slug;
                  onClose();
                  onOpenFullProduct(target);
                }}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                {locale === 'bn' ? 'পূর্ণ বিবরণ ও আউটলেট স্টক দেখুন →' : 'View Full Product & Outlet Stock →'}
              </button>
            </div>

            <div className="sm:col-span-7 space-y-4">
              <div className="space-y-1">
                <p className="text-xs text-stone-500">
                  {detail.product.brand} · {detail.product.fabric}
                </p>
                <h3 className="text-lg font-semibold text-stone-900">
                  {locale === 'bn' ? detail.product.nameBn : detail.product.nameEn}
                </h3>
                <div className="flex items-baseline gap-2.5 tabular-nums pt-0.5">
                  <span className="text-lg font-bold text-stone-900">
                    {formatPrice(displayPricePoisha)}
                  </span>
                  {detail.product.discountPricePoisha !== null && (
                    <span className="text-xs text-stone-400 line-through">
                      {formatPrice(detail.product.basePricePoisha)}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-stone-700">
                  {dict.pdp.colorLabel}:{' '}
                  <span className="text-teal-700 font-semibold">{selectedColor ?? '—'}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {colorOptions.map((c) => {
                    const active = selectedColor === c.colorName;
                    return (
                      <button
                        key={c.colorName}
                        type="button"
                        onClick={() => handleSelectColor(c.colorName)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                          active
                            ? 'border-teal-700 bg-teal-50 text-teal-900'
                            : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-stone-300"
                          style={{ backgroundColor: c.colorHex }}
                        />
                        {c.colorName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-stone-700">
                  {dict.pdp.sizeLabel}:{' '}
                  <span className="text-teal-700 font-semibold">{selectedSize ?? '—'}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {sizeOptions.map((sz) => {
                    const active = selectedSize === sz.size;
                    return (
                      <button
                        key={sz.variant.id}
                        type="button"
                        disabled={!sz.inStock}
                        onClick={() => {
                          setSelectedSize(sz.size);
                          setQty(1);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                          !sz.inStock
                            ? 'border-stone-200 bg-stone-100 text-stone-400 line-through opacity-50 cursor-not-allowed'
                            : active
                              ? 'border-teal-700 bg-teal-700 text-white cursor-pointer'
                              : 'border-stone-300 bg-white text-stone-800 hover:border-stone-400 cursor-pointer'
                        }`}
                      >
                        {sz.size}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <div className="inline-flex items-center border border-stone-300 rounded-lg bg-white">
                  <button
                    type="button"
                    disabled={!canOrder || qty <= 1}
                    onClick={() => setQty((n) => Math.max(1, n - 1))}
                    aria-label="Decrease quantity"
                    className="p-2 text-stone-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-xs font-semibold tabular-nums">
                    {formatCount(qty)}
                  </span>
                  <button
                    type="button"
                    disabled={!canOrder || qty >= maxQty}
                    onClick={() => setQty((n) => Math.min(maxQty, n + 1))}
                    aria-label="Increase quantity"
                    className="p-2 text-stone-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!canOrder}
                  onClick={() => {
                    if (!selectedSizeOption) return;
                    addItem(selectedSizeOption.variant.sku, qty, { openDrawer: true });
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  {dict.actions.addToBag}
                </button>

                <button
                  type="button"
                  disabled={!canOrder}
                  onClick={() => {
                    if (!selectedSizeOption) return;
                    addItem(selectedSizeOption.variant.sku, qty, { openDrawer: false });
                    onClose();
                    onProceedToCheckout();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 hover:bg-teal-100 disabled:opacity-40 rounded-lg whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>{dict.actions.buyNow}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
