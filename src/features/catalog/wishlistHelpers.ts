/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ProductDetailAggregate } from '../../services/repositories/interfaces';
import type { Poisha } from '../../shared/types/domain';
import {
  getColorOptions,
  getEffectiveVariantPricePoisha,
  getSizeOptionsForColor,
  resolveSizeAfterColorChange,
  type ColorOption,
  type SizeOption,
} from './variantLogic';

export interface WishlistSelectionState {
  colorName: string | null;
  size: string | null;
}

export interface WishlistProductSummary {
  productId: string;
  colors: ColorOption[];
  selectedColor: string | null;
  sizesForColor: SizeOption[];
  selectedSizeOption: SizeOption | null;
  totalAvailable: number;
  unitPricePoisha: Poisha;
  inStock: boolean;
}

/**
 * Resolves valid default or user-chosen color/size selection and stock summary
 * for a saved wishlist aggregate.
 */
export function resolveWishlistProductSummary(
  agg: ProductDetailAggregate,
  selection?: WishlistSelectionState,
  outletId?: string,
): WishlistProductSummary {
  const colors = getColorOptions(agg.variants, agg.images, agg.inventory, outletId);
  const totalAvailable = colors.reduce((sum, c) => sum + c.totalAvailable, 0);

  const requestedColor = selection?.colorName ?? null;
  const matchedRequestedColor = requestedColor
    ? colors.find((c) => c.colorName.toLowerCase() === requestedColor.toLowerCase())?.colorName ??
      null
    : null;

  const firstInStockColor =
    colors.find((c) => c.totalAvailable > 0)?.colorName ?? colors[0]?.colorName ?? null;
  const selectedColor = matchedRequestedColor ?? firstInStockColor;

  const sizesForColor = selectedColor
    ? getSizeOptionsForColor(agg.variants, agg.inventory, selectedColor, outletId)
    : [];

  let selectedSize: string | null = null;
  if (selectedColor) {
    const resolvedRequested = resolveSizeAfterColorChange(
      agg.variants,
      agg.inventory,
      selectedColor,
      selection?.size ?? null,
      outletId,
    );
    selectedSize =
      resolvedRequested ?? sizesForColor.find((s) => s.inStock)?.size ?? null;
  }

  const selectedSizeOption =
    sizesForColor.find((s) => s.size === selectedSize && s.inStock) ?? null;

  const unitPricePoisha = getEffectiveVariantPricePoisha(
    agg.product,
    selectedSizeOption?.variant ?? null,
  );

  return {
    productId: agg.product.id,
    colors,
    selectedColor,
    sizesForColor,
    selectedSizeOption,
    totalAvailable,
    unitPricePoisha,
    inStock: Boolean(selectedSizeOption && selectedSizeOption.available > 0),
  };
}

export interface BatchWishlistAdditions {
  items: Array<{ variantSku: string; qty: number }>;
  skippedOutOfStockCount: number;
  totalEstimatedPoisha: Poisha;
}

/**
 * Collects all orderable variant SKUs from a list of resolved wishlist summaries
 * so the user can move all available saved items to the bag in one click.
 */
export function buildBatchWishlistCartAdditions(
  summaries: ReadonlyArray<WishlistProductSummary>,
): BatchWishlistAdditions {
  const items: Array<{ variantSku: string; qty: number }> = [];
  let skippedOutOfStockCount = 0;
  let totalEstimatedPoisha = 0;

  for (const summary of summaries) {
    if (summary.selectedSizeOption && summary.selectedSizeOption.available > 0) {
      items.push({ variantSku: summary.selectedSizeOption.variant.sku, qty: 1 });
      totalEstimatedPoisha += summary.unitPricePoisha;
    } else {
      skippedOutOfStockCount += 1;
    }
  }

  return { items, skippedOutOfStockCount, totalEstimatedPoisha };
}

export function sumWishlistEstimatedPoisha(
  summaries: ReadonlyArray<WishlistProductSummary>,
): Poisha {
  return summaries.reduce((sum, s) => sum + s.unitPricePoisha, 0);
}
