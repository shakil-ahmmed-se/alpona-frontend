/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFreeDeliveryProgress } from './shippingProgress';

test('computeFreeDeliveryProgress computes remaining poisha and clamped percentage', () => {
  const res = computeFreeDeliveryProgress(180000, {
    feePoisha: 6000,
    freeAbovePoisha: 300000,
  });
  assert.equal(res.hasThreshold, true);
  assert.equal(res.unlocked, false);
  assert.equal(res.remainingPoisha, 120000);
  assert.equal(res.progressPercent, 60);
});

test('computeFreeDeliveryProgress unlocks at or above threshold', () => {
  const res = computeFreeDeliveryProgress(350000, {
    feePoisha: 6000,
    freeAbovePoisha: 300000,
  });
  assert.equal(res.hasThreshold, true);
  assert.equal(res.unlocked, true);
  assert.equal(res.remainingPoisha, 0);
  assert.equal(res.progressPercent, 100);
});

test('computeFreeDeliveryProgress handles free pickup zones with no threshold', () => {
  const res = computeFreeDeliveryProgress(120000, {
    feePoisha: 0,
    freeAbovePoisha: null,
  });
  assert.equal(res.hasThreshold, false);
  assert.equal(res.unlocked, true);
  assert.equal(res.remainingPoisha, 0);
});
