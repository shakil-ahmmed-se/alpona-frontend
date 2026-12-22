/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProductStockRecord,
  filterAndRankProductsByQuery,
  levenshteinDistance,
  selectHomeCuratedCollections,
} from './searchAndStock';
import type { InventoryItem, Product, Variant } from '../../shared/types/domain';

function makeProduct(overrides: Partial<Product> & Pick<Product, 'id' | 'slug' | 'nameEn'>): Product {
  return {
    categoryId: 'cat-panjabi',
    nameBn: overrides.nameEn,
    brand: 'Alpona',
    fabric: '100% Cotton',
    descriptionEn: 'Breathable cotton garment',
    descriptionBn: 'কটন পোশাক',
    basePricePoisha: 200000,
    discountPricePoisha: null,
    rating: 4.5,
    tags: [],
    isPublished: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('levenshteinDistance handles identical, single-edit, and multi-edit strings', () => {
  assert.equal(levenshteinDistance('panjabi', 'panjabi'), 0);
  assert.equal(levenshteinDistance('panjbi', 'panjabi'), 1);
  assert.equal(levenshteinDistance('jamdni', 'jamdani'), 1);
  assert.equal(levenshteinDistance('', 'kurti'), 5);
});

test('filterAndRankProductsByQuery returns exact matches without fuzzy flag', () => {
  const products = [
    makeProduct({ id: 'p1', slug: 'cotton-panjabi', nameEn: 'Embroidered Cotton Panjabi' }),
    makeProduct({ id: 'p2', slug: 'jamdani-saree', nameEn: 'Narayanganj Jamdani Saree' }),
  ];

  const res = filterAndRankProductsByQuery(products, 'panjabi');
  assert.equal(res.fuzzyMatched, false);
  assert.deepEqual(res.items.map((p) => p.id), ['p1']);
});

test('filterAndRankProductsByQuery tolerates typos in product names', () => {
  const products = [
    makeProduct({ id: 'p1', slug: 'cotton-panjabi', nameEn: 'Embroidered Cotton Panjabi' }),
    makeProduct({ id: 'p2', slug: 'jamdani-saree', nameEn: 'Narayanganj Jamdani Saree' }),
    makeProduct({ id: 'p3', slug: 'linen-kurti', nameEn: 'Block-Print Linen Kurti' }),
  ];

  const panjabiRes = filterAndRankProductsByQuery(products, 'panjbi');
  assert.equal(panjabiRes.fuzzyMatched, true);
  assert.equal(panjabiRes.items[0]?.id, 'p1');

  const jamdaniRes = filterAndRankProductsByQuery(products, 'jamdni');
  assert.equal(jamdaniRes.fuzzyMatched, true);
  assert.equal(jamdaniRes.items[0]?.id, 'p2');

  const kurtiRes = filterAndRankProductsByQuery(products, 'kurte');
  assert.equal(kurtiRes.fuzzyMatched, true);
  assert.equal(kurtiRes.items[0]?.id, 'p3');

  const emptyRes = filterAndRankProductsByQuery(products, 'zzzzqqqxxx');
  assert.equal(emptyRes.fuzzyMatched, false);
  assert.equal(emptyRes.items.length, 0);
});

test('computeProductStockRecord classifies out_of_stock, low_stock, and in_stock', () => {
  const variants: Variant[] = [
    { id: 'v1', productId: 'p1', sku: 'SKU-1', colorName: 'Navy', colorHex: '#000000', size: 'M', priceOverridePoisha: null, costPoisha: 100000 },
    { id: 'v2', productId: 'p2', sku: 'SKU-2', colorName: 'Navy', colorHex: '#000000', size: 'M', priceOverridePoisha: null, costPoisha: 100000 },
    { id: 'v3', productId: 'p3', sku: 'SKU-3', colorName: 'Navy', colorHex: '#000000', size: 'M', priceOverridePoisha: null, costPoisha: 100000 },
  ];
  const inventory: InventoryItem[] = [
    { variantId: 'v1', outletId: 'out-1', onHand: 3, reserved: 3, reorderLevel: 2, updatedAt: '' },
    { variantId: 'v2', outletId: 'out-1', onHand: 8, reserved: 2, reorderLevel: 2, updatedAt: '' },
    { variantId: 'v3', outletId: 'out-1', onHand: 20, reserved: 2, reorderLevel: 2, updatedAt: '' },
  ];

  const stock = computeProductStockRecord(variants, inventory, 10);
  assert.deepEqual(stock.p1, { available: 0, status: 'out_of_stock' });
  assert.deepEqual(stock.p2, { available: 6, status: 'low_stock' });
  assert.deepEqual(stock.p3, { available: 18, status: 'in_stock' });
});

test('selectHomeCuratedCollections orders newest, bestsellers, and deepest discounts', () => {
  const products = [
    makeProduct({ id: 'old-sale', slug: 'old-sale', nameEn: 'Old Sale', createdAt: '2026-10-01T00:00:00.000Z', basePricePoisha: 200000, discountPricePoisha: 140000, rating: 4.4 }),
    makeProduct({ id: 'newest', slug: 'newest', nameEn: 'Newest Item', createdAt: '2026-12-10T00:00:00.000Z', rating: 4.3 }),
    makeProduct({ id: 'best', slug: 'best', nameEn: 'Best Seller', createdAt: '2026-11-01T00:00:00.000Z', tags: ['bestseller'], rating: 4.9, basePricePoisha: 200000, discountPricePoisha: 180000 }),
    makeProduct({ id: 'draft', slug: 'draft', nameEn: 'Unpublished', isPublished: false, createdAt: '2026-12-20T00:00:00.000Z' }),
  ];

  const curated = selectHomeCuratedCollections(products, 2);
  assert.deepEqual(curated.newArrivals.map((p) => p.id), ['newest', 'best']);
  assert.equal(curated.bestSellers[0]?.id, 'best');
  assert.deepEqual(curated.offers.map((p) => p.id), ['old-sale', 'best']);
});

test('selectHomeCuratedCollections diversifies across categories before repeating', () => {
  const products = [
    makeProduct({ id: 'a1', slug: 'a1', nameEn: 'Acc 1', categoryId: 'cat-accessories', createdAt: '2026-12-12T00:00:00.000Z' }),
    makeProduct({ id: 'a2', slug: 'a2', nameEn: 'Acc 2', categoryId: 'cat-accessories', createdAt: '2026-12-11T00:00:00.000Z' }),
    makeProduct({ id: 'a3', slug: 'a3', nameEn: 'Acc 3', categoryId: 'cat-accessories', createdAt: '2026-12-10T00:00:00.000Z' }),
    makeProduct({ id: 'k1', slug: 'k1', nameEn: 'Kurti 1', categoryId: 'cat-kurtis', createdAt: '2026-12-05T00:00:00.000Z' }),
    makeProduct({ id: 's1', slug: 's1', nameEn: 'Shirt 1', categoryId: 'cat-shirts', createdAt: '2026-12-04T00:00:00.000Z' }),
    makeProduct({ id: 'kid1', slug: 'kid1', nameEn: 'Kids 1', categoryId: 'cat-kids', createdAt: '2026-12-03T00:00:00.000Z' }),
  ];

  const curated = selectHomeCuratedCollections(products, 4);
  assert.deepEqual(
    curated.newArrivals.map((p) => p.id),
    ['a1', 'k1', 's1', 'kid1'],
  );

  // When a custom visual group key collapses two categories together, it spreads across remaining groups first.
  const visualGrouped = selectHomeCuratedCollections(products, 3, (p) =>
    p.categoryId === 'cat-kurtis' ? 'group-a' : p.categoryId === 'cat-accessories' ? 'group-a' : p.categoryId,
  );
  assert.deepEqual(
    visualGrouped.newArrivals.map((p) => p.id),
    ['a1', 's1', 'kid1'],
  );
});
