/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CartItem,
  Coupon,
  DeliveryZone,
  InventoryItem,
  Poisha,
  Product,
  Variant,
} from '../../shared/types/domain';
import {
  calculateLineTotalPoisha,
  calculateOrderTotals,
  calculatePercentPoisha,
} from '../../shared/utils/money';
import { getEffectiveVariantPricePoisha, getVariantAvailableStock } from '../catalog/variantLogic';

export interface ValidatedCartLine {
  variantSku: string;
  variantId: string;
  productId: string;
  productSlug: string;
  productNameEn: string;
  productNameBn: string;
  colorName: string;
  colorHex: string;
  size: string;
  imageUrl: string;
  requestedQty: number;
  maxAllowedQty: number;
  unitPricePoisha: Poisha;
  lineTotalPoisha: Poisha;
  issue: 'ok' | 'out_of_stock' | 'qty_reduced' | 'missing';
  issueMessage: string | null;
}

export interface CartValidationResult {
  lines: ValidatedCartLine[];
  hasIssues: boolean;
  subtotalPoisha: Poisha;
  discountPoisha: Poisha;
  couponError: string | null;
  /** Authoritative validation error returned by the API cart endpoint. */
  error?: string | null;
  vatPoisha: Poisha;
  deliveryFeePoisha: Poisha;
  grandTotalPoisha: Poisha;
}

export function evaluateCouponDiscountPoisha(
  coupon: Coupon | null | undefined,
  subtotalPoisha: Poisha,
  nowMs = Date.now(),
): { discountPoisha: Poisha; error: string | null } {
  if (!coupon) return { discountPoisha: 0, error: null };
  if (!coupon.isActive) return { discountPoisha: 0, error: 'Coupon is no longer active.' };
  if (Date.parse(coupon.expiresAt) <= nowMs) {
    return { discountPoisha: 0, error: 'Coupon has expired.' };
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return { discountPoisha: 0, error: 'Coupon usage limit reached.' };
  }
  if (subtotalPoisha < coupon.minCartPoisha) {
    return {
      discountPoisha: 0,
      error: `Minimum cart of ৳${Math.ceil(coupon.minCartPoisha / 100)} required for ${coupon.code}.`,
    };
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? calculatePercentPoisha(subtotalPoisha, coupon.discountValue)
      : coupon.discountValue;

  return {
    discountPoisha: Math.min(subtotalPoisha, rawDiscount),
    error: null,
  };
}

export function computeDeliveryFeePoisha(
  zone: DeliveryZone | null | undefined,
  subtotalAfterDiscountPoisha: Poisha,
): Poisha {
  if (!zone || subtotalAfterDiscountPoisha <= 0) return 0;
  if (zone.freeAbovePoisha !== null && subtotalAfterDiscountPoisha >= zone.freeAbovePoisha) {
    return 0;
  }
  return zone.feePoisha;
}

export function validateAndPriceCart(params: {
  items: ReadonlyArray<CartItem>;
  products: ReadonlyArray<Product>;
  variants: ReadonlyArray<Variant>;
  inventory: ReadonlyArray<InventoryItem>;
  productImageByProductAndColor: Map<string, string>;
  coupon: Coupon | null;
  deliveryZone: DeliveryZone | null;
  vatRatePercent: number;
  maxQtyPerVariant?: number;
  outletId?: string;
}): CartValidationResult {
  const maxPerVar = params.maxQtyPerVariant ?? 5;
  const lines: ValidatedCartLine[] = [];
  let hasIssues = false;

  for (const item of params.items) {
    const variant = params.variants.find((v) => v.sku === item.variantSku);
    const product = variant
      ? params.products.find((p) => p.id === variant.productId && p.isPublished)
      : undefined;

    if (!variant || !product) {
      hasIssues = true;
      lines.push({
        variantSku: item.variantSku,
        variantId: '',
        productId: '',
        productSlug: '',
        productNameEn: item.variantSku,
        productNameBn: item.variantSku,
        colorName: '',
        colorHex: '#27272A',
        size: '',
        imageUrl: '',
        requestedQty: item.qty,
        maxAllowedQty: 0,
        unitPricePoisha: 0,
        lineTotalPoisha: 0,
        issue: 'missing',
        issueMessage: 'This item is no longer available.',
      });
      continue;
    }

    const available = getVariantAvailableStock(variant.id, params.inventory, params.outletId);
    const maxAllowed = Math.min(available, maxPerVar);
    const unitPricePoisha = getEffectiveVariantPricePoisha(product, variant);
    const imageUrl =
      params.productImageByProductAndColor.get(`${product.id}::${variant.colorName}`) ?? '';

    if (available <= 0) {
      hasIssues = true;
      lines.push({
        variantSku: variant.sku,
        variantId: variant.id,
        productId: product.id,
        productSlug: product.slug,
        productNameEn: product.nameEn,
        productNameBn: product.nameBn,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        size: variant.size,
        imageUrl,
        requestedQty: item.qty,
        maxAllowedQty: 0,
        unitPricePoisha,
        lineTotalPoisha: 0,
        issue: 'out_of_stock',
        issueMessage: 'Out of stock — remove or choose another outlet.',
      });
      continue;
    }

    const effectiveQty = Math.min(item.qty, maxAllowed);
    const qtyReduced = item.qty > maxAllowed;
    if (qtyReduced) hasIssues = true;

    lines.push({
      variantSku: variant.sku,
      variantId: variant.id,
      productId: product.id,
      productSlug: product.slug,
      productNameEn: product.nameEn,
      productNameBn: product.nameBn,
      colorName: variant.colorName,
      colorHex: variant.colorHex,
      size: variant.size,
      imageUrl,
      requestedQty: item.qty,
      maxAllowedQty: maxAllowed,
      unitPricePoisha,
      lineTotalPoisha: calculateLineTotalPoisha(unitPricePoisha, effectiveQty),
      issue: qtyReduced ? 'qty_reduced' : 'ok',
      issueMessage: qtyReduced ? `Only ${maxAllowed} available — reduce quantity to proceed.` : null,
    });
  }

  const rawSubtotal = lines.reduce((sum, l) => sum + l.lineTotalPoisha, 0);
  const { discountPoisha, error: couponError } = evaluateCouponDiscountPoisha(
    params.coupon,
    rawSubtotal,
  );
  const deliveryFeePoisha = computeDeliveryFeePoisha(
    params.deliveryZone,
    rawSubtotal - discountPoisha,
  );
  const totals = calculateOrderTotals({
    lineTotalsPoisha: lines.map((l) => l.lineTotalPoisha),
    discountPoisha,
    vatRatePercent: params.vatRatePercent,
    deliveryFeePoisha,
  });

  return {
    lines,
    hasIssues,
    subtotalPoisha: totals.subtotalPoisha,
    discountPoisha: totals.discountPoisha,
    couponError,
    vatPoisha: totals.vatPoisha,
    deliveryFeePoisha: totals.deliveryFeePoisha,
    grandTotalPoisha: totals.grandTotalPoisha,
  };
}
