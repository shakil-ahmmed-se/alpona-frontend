/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductDetailAggregate } from '../../services/repositories/interfaces';
import {
  buildBatchWishlistCartAdditions,
  resolveWishlistProductSummary,
  sumWishlistEstimatedPoisha,
} from './wishlistHelpers';

const baseProduct: ProductDetailAggregate = {
  product: {
    id: 'prod-1',
    slug: 'dhakai-panjabi',
    categoryId: 'cat-panjabi',
    nameEn: 'Dhakai Panjabi',
    nameBn: 'ঢাকাই পাঞ্জাবি',
    descriptionEn: 'Handloom cotton',
    descriptionBn: 'তাঁত কটন',
    fabric: 'Cotton',
    brand: 'Alpona',
    tags: [],
    basePricePoisha: 200000,
    discountPricePoisha: 175000,
    rating: 4.8,
    isPublished: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  category: {
    id: 'cat-panjabi',
    slug: 'panjabi',
    nameEn: 'Panjabi',
    nameBn: 'পাঞ্জাবি',
    parentId: 'cat-men',
    sortOrder: 1,
  },
  images: [],
  variants: [
    {
      id: 'var-navy-m',
      productId: 'prod-1',
      sku: 'ALP-NAV-M',
      colorName: 'Navy',
      colorHex: '#1E293B',
      size: 'M',
      priceOverridePoisha: null,
      costPoisha: 110000,
    },
    {
      id: 'var-navy-l',
      productId: 'prod-1',
      sku: 'ALP-NAV-L',
      colorName: 'Navy',
      colorHex: '#1E293B',
      size: 'L',
      priceOverridePoisha: 185000,
      costPoisha: 115000,
    },
    {
      id: 'var-ivory-s',
      productId: 'prod-1',
      sku: 'ALP-IVR-S',
      colorName: 'Ivory',
      colorHex: '#FAF7F0',
      size: 'S',
      priceOverridePoisha: null,
      costPoisha: 110000,
    },
  ],
  inventory: [
    { outletId: 'out-dhn', variantId: 'var-navy-m', onHand: 0, reserved: 0, reorderLevel: 2, updatedAt: '2026-01-01T00:00:00.000Z' },
    { outletId: 'out-dhn', variantId: 'var-navy-l', onHand: 4, reserved: 1, reorderLevel: 2, updatedAt: '2026-01-01T00:00:00.000Z' },
    { outletId: 'out-utr', variantId: 'var-ivory-s', onHand: 2, reserved: 0, reorderLevel: 2, updatedAt: '2026-01-01T00:00:00.000Z' },
  ],
};

test('resolveWishlistProductSummary picks first in-stock size and respects variant price overrides', () => {
  const summary = resolveWishlistProductSummary(baseProduct);
  assert.equal(summary.selectedColor, 'Navy');
  assert.equal(summary.selectedSizeOption?.size, 'L');
  assert.equal(summary.selectedSizeOption?.variant.sku, 'ALP-NAV-L');
  assert.equal(summary.unitPricePoisha, 185000);
  assert.equal(summary.inStock, true);
  assert.equal(summary.totalAvailable, 5);
});

test('resolveWishlistProductSummary scopes availability to chosen pickup outlet', () => {
  const uttaraSummary = resolveWishlistProductSummary(baseProduct, undefined, 'out-utr');
  assert.equal(uttaraSummary.selectedColor, 'Ivory');
  assert.equal(uttaraSummary.selectedSizeOption?.size, 'S');
  assert.equal(uttaraSummary.totalAvailable, 2);
});

test('buildBatchWishlistCartAdditions includes only in-stock variants and counts skipped items', () => {
  const inStockSummary = resolveWishlistProductSummary(baseProduct);
  const outOfStockSummary: ProductDetailAggregate = {
    ...baseProduct,
    product: { ...baseProduct.product, id: 'prod-2', slug: 'sold-out' },
    inventory: [],
  };
  const soldOut = resolveWishlistProductSummary(outOfStockSummary);

  const batch = buildBatchWishlistCartAdditions([inStockSummary, soldOut]);
  assert.deepEqual(batch.items, [{ variantSku: 'ALP-NAV-L', qty: 1 }]);
  assert.equal(batch.skippedOutOfStockCount, 1);
  assert.equal(batch.totalEstimatedPoisha, 185000);
  assert.equal(sumWishlistEstimatedPoisha([inStockSummary, soldOut]), 185000 + 175000);
});
