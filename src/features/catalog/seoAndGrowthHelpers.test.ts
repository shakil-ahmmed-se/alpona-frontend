/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OrderPaymentStatus, type Order } from '../../shared/types/domain';
import {
  buildProductJsonLd,
  computeLoyaltyPoints,
  deriveLoyaltyTier,
  getFlashSaleCountdown,
  isValidNewsletterEmail,
} from './seoAndGrowthHelpers';

describe('seoAndGrowthHelpers', () => {
  it('builds Schema.org Product JSON-LD with BDT currency and availability', () => {
    const ld = buildProductJsonLd({
      name: 'Dhakai Cotton Panjabi',
      description: 'Handloom cotton panjabi',
      brand: 'Alpona',
      sku: 'PNJ-001',
      url: 'https://alpona.bd/?product=panjabi',
      imageUrl: 'https://alpona.bd/img.jpg',
      pricePoisha: 215050,
      inStock: true,
      ratingValue: 4.76,
      reviewCount: 12,
    });
    assert.equal(ld['@type'], 'Product');
    const offers = ld.offers as Record<string, unknown>;
    assert.equal(offers.priceCurrency, 'BDT');
    assert.equal(offers.price, '2150.50');
    assert.equal(offers.availability, 'https://schema.org/InStock');
    const rating = ld.aggregateRating as Record<string, unknown>;
    assert.equal(rating.ratingValue, 4.8);
    assert.equal(rating.reviewCount, 12);
  });

  it('computes flash sale countdown parts and marks expired timers', () => {
    const now = 1_000_000;
    const end = now + (2 * 3600 + 5 * 60 + 9) * 1000;
    assert.deepEqual(getFlashSaleCountdown(end, now), {
      hours: '02',
      minutes: '05',
      seconds: '09',
      expired: false,
    });
    assert.deepEqual(getFlashSaleCountdown(now - 5000, now), {
      hours: '00',
      minutes: '00',
      seconds: '00',
      expired: true,
    });
  });

  it('computes loyalty points and tier from paid orders only', () => {
    const orders = [
      { paymentStatus: OrderPaymentStatus.Paid, grandTotalPoisha: 1250000 },
      { paymentStatus: OrderPaymentStatus.PendingPayment, grandTotalPoisha: 500000 },
      { paymentStatus: OrderPaymentStatus.Cancelled, grandTotalPoisha: 900000 },
    ] as unknown as Order[];
    const summary = computeLoyaltyPoints(orders);
    assert.equal(summary.points, 125);
    assert.equal(summary.tier, 'Silver');
    assert.equal(summary.nextTierPoints, 300);
  });

  it('derives loyalty tier boundaries from the ledger point balance', () => {
    assert.deepEqual(deriveLoyaltyTier(0), { tier: 'Member', nextTierPoints: 100 });
    assert.deepEqual(deriveLoyaltyTier(99), { tier: 'Member', nextTierPoints: 100 });
    assert.deepEqual(deriveLoyaltyTier(100), { tier: 'Silver', nextTierPoints: 300 });
    assert.deepEqual(deriveLoyaltyTier(299), { tier: 'Silver', nextTierPoints: 300 });
    assert.deepEqual(deriveLoyaltyTier(300), { tier: 'Gold', nextTierPoints: null });
    assert.deepEqual(deriveLoyaltyTier(-25), { tier: 'Member', nextTierPoints: 100 });
  });

  it('validates newsletter email addresses', () => {
    assert.equal(isValidNewsletterEmail('buyer@alpona.bd'), true);
    assert.equal(isValidNewsletterEmail('not-an-email'), false);
    assert.equal(isValidNewsletterEmail('a@b'), false);
  });
});
