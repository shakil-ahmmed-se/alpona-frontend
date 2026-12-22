/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ProductReviewEntry {
  id: string;
  productId: string;
  authorName: string;
  city: string;
  rating: number;
  comment: string;
  createdAt: string;
  verifiedPurchase: boolean;
  photoDataUrl?: string;
  sellerReply?: string;
  sellerRepliedAt?: string;
  hidden?: boolean;
}

const REVIEWS_STORAGE_KEY = 'alpona_product_reviews_v1';

const SEEDED_AUTHORS = [
  { name: 'Farhana Islam', city: 'Dhanmondi, Dhaka' },
  { name: 'Mahmudul Hasan', city: 'Uttara, Dhaka' },
  { name: 'Nusrat Jahan', city: 'GEC Circle, Chattogram' },
  { name: 'Tariqul Karim', city: 'Banani, Dhaka' },
];

export function getSeededProductReviews(
  productId: string,
  productName: string,
  baseRating: number,
): ProductReviewEntry[] {
  const hash = productId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const first = SEEDED_AUTHORS[hash % SEEDED_AUTHORS.length];
  const second = SEEDED_AUTHORS[(hash + 1) % SEEDED_AUTHORS.length];

  return [
    {
      id: `seed-rev-${productId}-1`,
      productId,
      authorName: first.name,
      city: first.city,
      rating: Math.min(5, Math.max(4, Math.round(baseRating))),
      comment: `Comfortable weave and accurate sizing on the ${productName}. Picked up within 2 hours from the outlet without any hassle.`,
      createdAt: '2026-11-18T11:30:00.000Z',
      verifiedPurchase: true,
      sellerReply: 'Thank you for visiting our outlet! We appreciate your feedback.',
      sellerRepliedAt: '2026-11-19T09:00:00.000Z',
    },
    {
      id: `seed-rev-${productId}-2`,
      productId,
      authorName: second.name,
      city: second.city,
      rating: 5,
      comment: `Color stayed rich after the first gentle wash and stitching looks neat for festive wear.`,
      createdAt: '2026-12-02T15:10:00.000Z',
      verifiedPurchase: true,
    },
  ];
}

function readAllStoredReviews(): ProductReviewEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(REVIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ProductReviewEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAllStoredReviews(list: ProductReviewEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(REVIEWS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore localStorage quota failure
  }
}

export function loadAllUserReviews(): ProductReviewEntry[] {
  return readAllStoredReviews();
}

export function loadUserProductReviews(productId: string): ProductReviewEntry[] {
  return readAllStoredReviews().filter((r) => r.productId === productId && !r.hidden);
}

export function saveUserProductReview(entry: ProductReviewEntry): void {
  const prev = readAllStoredReviews();
  writeAllStoredReviews([entry, ...prev]);
}

export function saveSellerReply(reviewId: string, reply: string): ProductReviewEntry[] {
  const trimmed = reply.trim();
  const next = readAllStoredReviews().map((r) =>
    r.id === reviewId
      ? {
          ...r,
          sellerReply: trimmed || undefined,
          sellerRepliedAt: trimmed ? new Date().toISOString() : undefined,
        }
      : r,
  );
  writeAllStoredReviews(next);
  return next;
}

export function toggleReviewHidden(reviewId: string): ProductReviewEntry[] {
  const next = readAllStoredReviews().map((r) =>
    r.id === reviewId ? { ...r, hidden: !r.hidden } : r,
  );
  writeAllStoredReviews(next);
  return next;
}

export function deleteUserReview(reviewId: string): ProductReviewEntry[] {
  const next = readAllStoredReviews().filter((r) => r.id !== reviewId);
  writeAllStoredReviews(next);
  return next;
}

export function buildCustomerWhatsAppOrderText(params: {
  productName: string;
  colorName: string;
  size: string;
  sku: string;
  qty: number;
  priceFormatted: string;
  shareUrl: string;
}): string {
  return [
    `Assalamu Alaikum Alpona Team, I would like to order:`,
    `- Product: ${params.productName}`,
    `- Color / Size: ${params.colorName} / ${params.size}`,
    `- SKU: ${params.sku} (Qty: ${params.qty})`,
    `- Unit Price: ${params.priceFormatted}`,
    `- Link: ${params.shareUrl}`,
  ].join('\n');
}
