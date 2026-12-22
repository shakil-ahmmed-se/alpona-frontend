import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InventoryReservationEngine,
  assertValidFulfillmentTransition,
  assertValidOrderPaymentTransition,
} from './stateMachine';
import { OrderFulfillmentStatus, OrderPaymentStatus } from '../../shared/types/domain';

test('order payment and fulfillment state machines allow valid transitions and block invalid ones', () => {
  assert.doesNotThrow(() =>
    assertValidOrderPaymentTransition(OrderPaymentStatus.PendingPayment, OrderPaymentStatus.Paid),
  );
  assert.throws(() =>
    assertValidOrderPaymentTransition(OrderPaymentStatus.Paid, OrderPaymentStatus.PendingPayment),
  );
  assert.doesNotThrow(() =>
    assertValidFulfillmentTransition(OrderFulfillmentStatus.Pending, OrderFulfillmentStatus.Confirmed),
  );
  assert.throws(() =>
    assertValidFulfillmentTransition(OrderFulfillmentStatus.Delivered, OrderFulfillmentStatus.Packed),
  );
});

test('idempotent payment verification deducts stock once and ignores duplicate calls', () => {
  const engine = new InventoryReservationEngine([
    {
      variantId: 'var-panjabi-navy-m',
      outletId: 'out-dhn',
      onHand: 5,
      reserved: 0,
      reorderLevel: 2,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ]);

  const res = engine.reserve('ord-100', 'out-dhn', [{ variantId: 'var-panjabi-navy-m', qty: 2 }]);
  assert.equal(res.ok, true);
  assert.equal(engine.getAvailable('var-panjabi-navy-m', 'out-dhn'), 3);

  const firstCommit = engine.commitDeduction('ord-100', 'TRX-BKASH-901', 'u-1');
  const duplicateCommit = engine.commitDeduction('ord-100', 'TRX-BKASH-901', 'u-1');

  assert.equal(firstCommit, true);
  assert.equal(duplicateCommit, false);
  assert.equal(engine.getStock('var-panjabi-navy-m', 'out-dhn')?.onHand, 3);
  assert.equal(engine.getStock('var-panjabi-navy-m', 'out-dhn')?.reserved, 0);
  assert.equal(engine.getLedger().length, 1);
});

test('concurrent last-item race allows exactly one buyer to reserve', () => {
  const engine = new InventoryReservationEngine([
    {
      variantId: 'var-jamdani-red-free',
      outletId: 'out-utr',
      onHand: 1,
      reserved: 0,
      reorderLevel: 1,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ]);

  const buyerA = engine.reserve('ord-buyer-a', 'out-utr', [
    { variantId: 'var-jamdani-red-free', qty: 1 },
  ]);
  const buyerB = engine.reserve('ord-buyer-b', 'out-utr', [
    { variantId: 'var-jamdani-red-free', qty: 1 },
  ]);

  assert.equal(buyerA.ok, true);
  assert.equal(buyerB.ok, false);
  assert.equal(engine.getAvailable('var-jamdani-red-free', 'out-utr'), 0);
});

test('failed payment releases reservation back to available stock', () => {
  const engine = new InventoryReservationEngine([
    {
      variantId: 'var-kurti-teal-l',
      outletId: 'out-ctg',
      onHand: 4,
      reserved: 0,
      reorderLevel: 2,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ]);

  engine.reserve('ord-fail', 'out-ctg', [{ variantId: 'var-kurti-teal-l', qty: 3 }]);
  assert.equal(engine.getAvailable('var-kurti-teal-l', 'out-ctg'), 1);

  const released = engine.release('ord-fail');
  assert.equal(released, true);
  assert.equal(engine.getAvailable('var-kurti-teal-l', 'out-ctg'), 4);
  assert.equal(engine.getStock('var-kurti-teal-l', 'out-ctg')?.onHand, 4);
});
