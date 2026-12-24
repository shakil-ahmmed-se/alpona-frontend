/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  InventoryItem,
  Product,
  ProductImage,
  Variant,
} from '../../shared/types/domain';

export interface ColorOption {
  colorName: string;
  colorHex: string;
  images: ProductImage[];
  totalAvailable: number;
}

export interface SizeOption {
  size: string;
  variant: Variant;
  available: number;
  inStock: boolean;
  lowStock: boolean;
}

export function getVariantAvailableStock(
  variantId: string,
  inventory: ReadonlyArray<InventoryItem>,
  outletId?: string,
): number {
  const filtered = inventory.filter(
    (inv) =>
      inv.variantId === variantId &&
      (!outletId || outletId === 'ALL' || inv.outletId === outletId),
  );
  const scoped = filtered.reduce((sum, inv) => sum + Math.max(0, inv.onHand - inv.reserved), 0);
  if (scoped > 0 || !outletId || outletId === 'ALL') return scoped;
  // Fallback: any inventory for this variant
  return inventory
    .filter((inv) => inv.variantId === variantId)
    .reduce((sum, inv) => sum + Math.max(0, inv.onHand - inv.reserved), 0);
}

export function getColorOptions(
  variants: ReadonlyArray<Variant>,
  images: ReadonlyArray<ProductImage>,
  inventory: ReadonlyArray<InventoryItem>,
  outletId?: string,
): ColorOption[] {
  const seen = new Map<string, ColorOption>();

  for (const variant of variants) {
    const avail = getVariantAvailableStock(variant.id, inventory, outletId);
    const existing = seen.get(variant.colorName);
    if (existing) {
      existing.totalAvailable += avail;
    } else {
      const colorImages = images
        .filter((img) => img.colorName.toLowerCase() === variant.colorName.toLowerCase())
        .sort((a, b) => a.sortOrder - b.sortOrder);
      seen.set(variant.colorName, {
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        images: colorImages,
        totalAvailable: avail,
      });
    }
  }

  return Array.from(seen.values());
}

export function getSizeOptionsForColor(
  variants: ReadonlyArray<Variant>,
  inventory: ReadonlyArray<InventoryItem>,
  colorName: string | null,
  outletId?: string,
): SizeOption[] {
  if (!colorName) return [];
  const matching = variants.filter(
    (v) => v.colorName.toLowerCase() === colorName.toLowerCase(),
  );
  return matching.map((variant) => {
    const available = getVariantAvailableStock(variant.id, inventory, outletId);
    return {
      size: variant.size,
      variant,
      available,
      inStock: available > 0,
      lowStock: available > 0 && available <= 3,
    };
  });
}

/**
 * Re-evaluates selected size whenever color changes.
 * Clears size if it does not exist or is out of stock for the newly chosen color.
 */
export function resolveSizeAfterColorChange(
  variants: ReadonlyArray<Variant>,
  inventory: ReadonlyArray<InventoryItem>,
  newColor: string,
  currentSize: string | null,
  outletId?: string,
): string | null {
  if (!currentSize) return null;
  const sizes = getSizeOptionsForColor(variants, inventory, newColor, outletId);
  const match = sizes.find((s) => s.size === currentSize && s.inStock);
  return match ? match.size : null;
}

export function getMaxOrderableQty(available: number, maxPerOrder = 5): number {
  if (available <= 0) return 0;
  return Math.min(available, Math.max(1, maxPerOrder));
}

export function getEffectiveVariantPricePoisha(
  product: Pick<Product, 'basePricePoisha' | 'discountPricePoisha'>,
  variant?: Pick<Variant, 'priceOverridePoisha'> | null,
): number {
  return variant?.priceOverridePoisha ?? product.discountPricePoisha ?? product.basePricePoisha;
}
