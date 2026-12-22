/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { OrderPaymentStatus, type Order, type Poisha } from '../../shared/types/domain';

export interface ProductJsonLdInput {
  name: string;
  description: string;
  brand: string;
  sku: string;
  url: string;
  imageUrl: string;
  pricePoisha: Poisha;
  inStock: boolean;
  ratingValue: number;
  reviewCount: number;
}

export function buildProductJsonLd(input: ProductJsonLdInput): Record<string, unknown> {
  const priceBdt = (Math.max(0, input.pricePoisha) / 100).toFixed(2);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.name,
    description: input.description,
    brand: {
      '@type': 'Brand',
      name: input.brand,
    },
    sku: input.sku,
    image: input.imageUrl ? [input.imageUrl] : undefined,
    offers: {
      '@type': 'Offer',
      url: input.url,
      priceCurrency: 'BDT',
      price: priceBdt,
      availability: input.inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    },
    ...(input.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(input.ratingValue.toFixed(1)),
            reviewCount: input.reviewCount,
          },
        }
      : {}),
  };
}

export interface CountdownParts {
  hours: string;
  minutes: string;
  seconds: string;
  expired: boolean;
}

export function getFlashSaleCountdown(endMs: number, nowMs = Date.now()): CountdownParts {
  const remainingSec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
  if (remainingSec <= 0) {
    return { hours: '00', minutes: '00', seconds: '00', expired: true };
  }
  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  return {
    hours: String(hrs).padStart(2, '0'),
    minutes: String(mins).padStart(2, '0'),
    seconds: String(secs).padStart(2, '0'),
    expired: false,
  };
}

export type LoyaltyTier = 'Member' | 'Silver' | 'Gold';

export interface LoyaltySummary {
  points: number;
  qualifyingSpendPoisha: Poisha;
  tier: LoyaltyTier;
  nextTierPoints: number | null;
}

export function computeLoyaltyPoints(orders: ReadonlyArray<Order>): LoyaltySummary {
  const qualifyingSpendPoisha = orders
    .filter((o) => o.paymentStatus === OrderPaymentStatus.Paid)
    .reduce((sum, o) => sum + o.grandTotalPoisha, 0);

  // 1 point per ৳100 paid
  const points = Math.floor(qualifyingSpendPoisha / 10000);
  let tier: LoyaltyTier = 'Member';
  let nextTierPoints: number | null = 100;
  if (points >= 300) {
    tier = 'Gold';
    nextTierPoints = null;
  } else if (points >= 100) {
    tier = 'Silver';
    nextTierPoints = 300;
  }

  return {
    points,
    qualifyingSpendPoisha,
    tier,
    nextTierPoints,
  };
}

const NEWSLETTER_STORAGE_KEY = 'alpona_newsletter_emails_v1';

export function isValidNewsletterEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
}

export function saveNewsletterEmail(raw: string): 'saved' | 'duplicate' | 'invalid' {
  const email = raw.trim().toLowerCase();
  if (!isValidNewsletterEmail(email)) return 'invalid';
  if (typeof window === 'undefined' || !window.localStorage) return 'saved';
  try {
    const existingRaw = window.localStorage.getItem(NEWSLETTER_STORAGE_KEY);
    const list = existingRaw ? (JSON.parse(existingRaw) as string[]) : [];
    const safeList = Array.isArray(list) ? list : [];
    if (safeList.includes(email)) return 'duplicate';
    window.localStorage.setItem(NEWSLETTER_STORAGE_KEY, JSON.stringify([email, ...safeList]));
    return 'saved';
  } catch {
    return 'saved';
  }
}
