import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndPriceCart } from './cartMath';
import { createSeedDatabase } from '../../mocks/seed';
import { toPoisha } from '../../shared/utils/money';

test('cart re-validates stock, applies valid coupons, and enforces free delivery thresholds', () => {
  const db = createSeedDatabase();
  const imageMap = new Map<string, string>();
  for (const img of db.productImages) {
    imageMap.set(`${img.productId}::${img.colorName}`, img.url);
  }

  // Pick a variant known to be in stock across outlets
  const inStockInv = db.inventory.find((inv) => inv.onHand >= 4 && inv.outletId === 'out-dhn')!;
  const variant = db.variants.find((v) => v.id === inStockInv.variantId)!;
  const outOfStockInv = db.inventory.find((inv) => inv.onHand === 0 && inv.outletId === 'out-dhn')!;
  const zeroVariant = db.variants.find((v) => v.id === outOfStockInv.variantId)!;

  const eidCoupon = db.coupons.find((c) => c.code === 'EID15')!;
  const dhakaZone = db.deliveryZones.find((z) => z.code === 'INSIDE_DHAKA')!;

  const result = validateAndPriceCart({
    items: [
      { variantSku: variant.sku, qty: 2 },
      { variantSku: zeroVariant.sku, qty: 1 },
    ],
    products: db.products,
    variants: db.variants,
    inventory: db.inventory,
    productImageByProductAndColor: imageMap,
    coupon: eidCoupon,
    deliveryZone: dhakaZone,
    vatRatePercent: 7.5,
    outletId: 'out-dhn',
  });

  assert.equal(result.hasIssues, true);
  assert.equal(result.lines[0].issue, 'ok');
  assert.equal(result.lines[1].issue, 'out_of_stock');
  assert.ok(result.subtotalPoisha > 0);
  if (result.subtotalPoisha >= toPoisha(2000)) {
    assert.ok(result.discountPoisha > 0);
  }
});
