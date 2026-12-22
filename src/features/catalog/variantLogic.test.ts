import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getColorOptions,
  getMaxOrderableQty,
  getSizeOptionsForColor,
  resolveSizeAfterColorChange,
} from './variantLogic';
import type { InventoryItem, ProductImage, Variant } from '../../shared/types/domain';

const variants: Variant[] = [
  { id: 'v1', productId: 'p1', sku: 'SKU-NVY-M', colorName: 'Navy', colorHex: '#1E3A5F', size: 'M', priceOverridePoisha: null, costPoisha: 100000 },
  { id: 'v2', productId: 'p1', sku: 'SKU-NVY-XL', colorName: 'Navy', colorHex: '#1E3A5F', size: 'XL', priceOverridePoisha: null, costPoisha: 100000 },
  { id: 'v3', productId: 'p1', sku: 'SKU-IVR-M', colorName: 'Ivory', colorHex: '#EDE8DC', size: 'M', priceOverridePoisha: null, costPoisha: 100000 },
  { id: 'v4', productId: 'p1', sku: 'SKU-IVR-XL', colorName: 'Ivory', colorHex: '#EDE8DC', size: 'XL', priceOverridePoisha: null, costPoisha: 100000 },
];

const images: ProductImage[] = [
  { id: 'i1', productId: 'p1', colorName: 'Navy', colorHex: '#1E3A5F', url: '/navy.jpg', altText: 'Navy', sortOrder: 0 },
  { id: 'i2', productId: 'p1', colorName: 'Ivory', colorHex: '#EDE8DC', url: '/ivory.jpg', altText: 'Ivory', sortOrder: 1 },
];

const inventory: InventoryItem[] = [
  { variantId: 'v1', outletId: 'out-dhn', onHand: 4, reserved: 1, reorderLevel: 2, updatedAt: '2026-12-01T00:00:00Z' },
  { variantId: 'v2', outletId: 'out-dhn', onHand: 2, reserved: 0, reorderLevel: 2, updatedAt: '2026-12-01T00:00:00Z' },
  { variantId: 'v3', outletId: 'out-dhn', onHand: 8, reserved: 0, reorderLevel: 2, updatedAt: '2026-12-01T00:00:00Z' },
  { variantId: 'v4', outletId: 'out-dhn', onHand: 0, reserved: 0, reorderLevel: 2, updatedAt: '2026-12-01T00:00:00Z' },
];

test('color options aggregate stock and swap color-specific gallery images', () => {
  const colors = getColorOptions(variants, images, inventory, 'out-dhn');
  assert.equal(colors.length, 2);
  assert.equal(colors[0].images[0].url, '/navy.jpg');
  assert.equal(colors[0].totalAvailable, 5);
  assert.equal(colors[1].images[0].url, '/ivory.jpg');
  assert.equal(colors[1].totalAvailable, 8);
});

test('size availability disables out-of-stock sizes and clears invalid selected size on color switch', () => {
  const ivorySizes = getSizeOptionsForColor(variants, inventory, 'Ivory', 'out-dhn');
  assert.equal(ivorySizes.find((s) => s.size === 'XL')?.inStock, false);
  assert.equal(ivorySizes.find((s) => s.size === 'M')?.inStock, true);

  // Switching from Navy XL -> Ivory clears XL because Ivory XL is out of stock
  assert.equal(resolveSizeAfterColorChange(variants, inventory, 'Ivory', 'XL', 'out-dhn'), null);
  // Switching from Navy M -> Ivory keeps M because Ivory M is in stock
  assert.equal(resolveSizeAfterColorChange(variants, inventory, 'Ivory', 'M', 'out-dhn'), 'M');
});

test('quantity stepper caps at min(available, maxPerOrder)', () => {
  assert.equal(getMaxOrderableQty(2, 5), 2);
  assert.equal(getMaxOrderableQty(12, 5), 5);
  assert.equal(getMaxOrderableQty(0, 5), 0);
});
