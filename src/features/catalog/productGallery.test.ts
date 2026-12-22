/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductGallerySlides,
  computeProductSpecs,
  computeVariantPriceSummary,
  formatDeliveryZoneInfo,
  stepGalleryIndex,
} from './productGalleryHelpers';

test('buildProductGallerySlides creates studio, on-person, detail, and atelier views', () => {
  const slides = buildProductGallerySlides({
    primaryImageUrl: '/studio.jpg',
    onPersonImageUrl: '/fit.jpg',
    atelierImageUrl: '/atelier.jpg',
  });

  assert.equal(slides.length, 4);
  assert.deepEqual(
    slides.map((s) => s.kind),
    ['studio', 'on_person', 'detail', 'atelier'],
  );
  assert.equal(slides[0]?.url, '/studio.jpg');
  assert.equal(slides[1]?.url, '/fit.jpg');
  assert.equal(slides[2]?.url, '/studio.jpg');
  assert.match(slides[2]?.imageClassName ?? '', /scale-125/);
  assert.equal(slides[3]?.url, '/atelier.jpg');

  const withSecondary = buildProductGallerySlides({
    primaryImageUrl: '/studio.jpg',
    onPersonImageUrl: '/fit.jpg',
    atelierImageUrl: '/atelier.jpg',
    secondaryImageUrl: '/detail-alt.jpg',
  });
  assert.equal(withSecondary[2]?.url, '/detail-alt.jpg');
  assert.doesNotMatch(withSecondary[2]?.imageClassName ?? '', /scale-125/);
});

test('computeVariantPriceSummary handles product discount and variant overrides accurately', () => {
  const discountedProduct = { basePricePoisha: 200000, discountPricePoisha: 160000 };
  assert.deepEqual(computeVariantPriceSummary(discountedProduct, null), {
    displayPricePoisha: 160000,
    compareAtPoisha: 200000,
    discountPercent: 20,
  });

  // Higher variant override should not display a misleading strikethrough discount
  assert.deepEqual(
    computeVariantPriceSummary(discountedProduct, { priceOverridePoisha: 220000 }),
    {
      displayPricePoisha: 220000,
      compareAtPoisha: null,
      discountPercent: null,
    },
  );

  // Lower variant override should compute discount against base price
  assert.deepEqual(
    computeVariantPriceSummary(discountedProduct, { priceOverridePoisha: 150000 }),
    {
      displayPricePoisha: 150000,
      compareAtPoisha: 200000,
      discountPercent: 25,
    },
  );
});

test('formatDeliveryZoneInfo splits zone label and ETA cleanly in English and Bangla', () => {
  const dhaka = formatDeliveryZoneInfo(
    {
      id: 'zone-dhaka',
      code: 'INSIDE_DHAKA',
      nameEn: 'Inside Dhaka (24–48h)',
      nameBn: 'ঢাকার ভেতরে (২৪–৪৮ ঘণ্টা)',
      feePoisha: 6000,
      freeAbovePoisha: 350000,
    },
    'en',
  );
  assert.equal(dhaka.label, 'Inside Dhaka');
  assert.equal(dhaka.eta, '24–48h');
  assert.equal(dhaka.isPickup, false);

  const pickup = formatDeliveryZoneInfo(
    {
      id: 'zone-pickup',
      code: 'OUTLET_PICKUP',
      nameEn: 'Pickup from Outlet (2h Ready)',
      nameBn: 'আউটলেট থেকে সংগ্রহ (২ ঘণ্টায় প্রস্তুত)',
      feePoisha: 0,
      freeAbovePoisha: null,
    },
    'bn',
  );
  assert.equal(pickup.label, 'আউটলেট থেকে সংগ্রহ');
  assert.equal(pickup.eta, '২ ঘণ্টায় প্রস্তুত');
  assert.equal(pickup.isPickup, true);
});

test('computeProductSpecs includes core apparel rows, variants, and selected SKU', () => {
  const rows = computeProductSpecs(
    { brand: 'Alpona', fabric: '100% Cotton', tags: [], categoryId: 'cat-panjabi' },
    { nameEn: 'Panjabi', nameBn: 'পাঞ্জাবি' },
    [
      { colorName: 'Navy', size: 'M', sku: 'ALP-1' },
      { colorName: 'Navy', size: 'L', sku: 'ALP-2' },
      { colorName: 'Ivory', size: 'M', sku: 'ALP-3' },
    ],
    'ALP-2',
  );

  const byLabel = new Map(rows.map((r) => [r.labelEn, r.valueEn]));
  assert.equal(byLabel.get('Brand'), 'Alpona');
  assert.equal(byLabel.get('Available Colors'), 'Navy, Ivory');
  assert.equal(byLabel.get('Size Range'), 'M, L');
  assert.equal(byLabel.get('Selected SKU'), 'ALP-2');
});

test('stepGalleryIndex wraps around cleanly in both directions', () => {
  assert.equal(stepGalleryIndex(0, -1, 4), 3);
  assert.equal(stepGalleryIndex(3, 1, 4), 0);
  assert.equal(stepGalleryIndex(1, 1, 4), 2);
  assert.equal(stepGalleryIndex(0, 1, 0), 0);
});
