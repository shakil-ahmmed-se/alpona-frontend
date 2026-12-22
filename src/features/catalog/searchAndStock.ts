/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InventoryItem, Product, Variant } from '../../shared/types/domain';

export type ProductStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface ProductStockInfo {
  available: number;
  status: ProductStockStatus;
}

export const LOW_STOCK_THRESHOLD = 10;

/**
 * Standard Levenshtein edit distance between two lowercase strings.
 * Bounded early-exit is not needed for short catalog terms (< 40 chars).
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u0980-\u09ff]+/i)
    .filter((token) => token.length >= 2);
}

function maxAllowedEdits(tokenLen: number): number {
  if (tokenLen <= 2) return 0;
  if (tokenLen <= 5) return 1;
  if (tokenLen <= 9) return 2;
  return 2;
}

export interface SearchRankResult {
  items: Product[];
  fuzzyMatched: boolean;
}

/**
 * Matches products using exact substring search first, and falls back to
 * token-level edit-distance fuzzy matching when exact matching returns empty.
 */
export function filterAndRankProductsByQuery(
  products: ReadonlyArray<Product>,
  rawQuery: string,
): SearchRankResult {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return { items: [...products], fuzzyMatched: false };
  }

  const exactMatches = products.filter(
    (p) =>
      p.nameEn.toLowerCase().includes(q) ||
      p.nameBn.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.fabric.toLowerCase().includes(q) ||
      p.tags.some((tag) => tag.toLowerCase().includes(q)),
  );

  if (exactMatches.length > 0) {
    return { items: exactMatches, fuzzyMatched: false };
  }

  const queryTokens = tokenize(q);
  if (queryTokens.length === 0) {
    return { items: [], fuzzyMatched: false };
  }

  const scored: Array<{ product: Product; score: number }> = [];

  for (const product of products) {
    const haystackTokens = Array.from(
      new Set(
        tokenize(
          [
            product.nameEn,
            product.nameBn,
            product.brand,
            product.fabric,
            ...product.tags,
          ].join(' '),
        ),
      ),
    );

    let totalDistance = 0;
    let allTokensMatched = true;

    for (const qToken of queryTokens) {
      const budget = maxAllowedEdits(qToken.length);
      let bestDist = Infinity;

      for (const hToken of haystackTokens) {
        if (hToken.includes(qToken) || qToken.includes(hToken)) {
          bestDist = Math.min(bestDist, 0.25);
          continue;
        }
        if (budget === 0) continue;
        // Skip pairs whose length difference already exceeds the edit budget
        if (Math.abs(hToken.length - qToken.length) > budget) continue;

        const dist = levenshteinDistance(qToken, hToken);
        if (dist <= budget && dist < bestDist) {
          bestDist = dist;
        }
      }

      if (!Number.isFinite(bestDist)) {
        allTokensMatched = false;
        break;
      }
      totalDistance += bestDist;
    }

    if (allTokensMatched) {
      scored.push({ product, score: totalDistance });
    }
  }

  scored.sort(
    (a, b) => a.score - b.score || b.product.rating - a.product.rating,
  );

  return {
    items: scored.map((entry) => entry.product),
    fuzzyMatched: scored.length > 0,
  };
}

/**
 * Computes total available stock and status across all variants/outlets for each product.
 */
export function computeProductStockRecord(
  variants: ReadonlyArray<Variant>,
  inventory: ReadonlyArray<InventoryItem>,
  lowStockThreshold = LOW_STOCK_THRESHOLD,
): Record<string, ProductStockInfo> {
  const variantToProduct = new Map<string, string>();
  const totals = new Map<string, number>();

  for (const variant of variants) {
    variantToProduct.set(variant.id, variant.productId);
    if (!totals.has(variant.productId)) {
      totals.set(variant.productId, 0);
    }
  }

  for (const item of inventory) {
    const productId = variantToProduct.get(item.variantId);
    if (!productId) continue;
    const avail = Math.max(0, item.onHand - item.reserved);
    totals.set(productId, (totals.get(productId) ?? 0) + avail);
  }

  const record: Record<string, ProductStockInfo> = {};
  for (const [productId, available] of totals.entries()) {
    const status: ProductStockStatus =
      available <= 0
        ? 'out_of_stock'
        : available <= lowStockThreshold
          ? 'low_stock'
          : 'in_stock';
    record[productId] = { available, status };
  }

  return record;
}

export interface HomeCuratedCollections {
  newArrivals: Product[];
  bestSellers: Product[];
  offers: Product[];
}

function pickDiverse(
  sorted: ReadonlyArray<Product>,
  limit: number,
  getGroupKey: (product: Product) => string,
): Product[] {
  const picked: Product[] = [];
  const usedIds = new Set<string>();
  const usedGroups = new Set<string>();

  // First pass: pick the highest-ranked product from each distinct group.
  for (const product of sorted) {
    if (picked.length >= limit) break;
    const key = getGroupKey(product);
    if (usedGroups.has(key)) continue;
    usedGroups.add(key);
    usedIds.add(product.id);
    picked.push(product);
  }

  // Second pass: fill any remaining slots strictly by rank order.
  for (const product of sorted) {
    if (picked.length >= limit) break;
    if (usedIds.has(product.id)) continue;
    usedIds.add(product.id);
    picked.push(product);
  }

  return picked;
}

/**
 * Builds curated New Arrivals, Best Sellers, and Offers shelves from catalog products,
 * prioritizing variety across categories (or custom visual group keys) before repeating.
 */
export function selectHomeCuratedCollections(
  products: ReadonlyArray<Product>,
  limit = 4,
  getGroupKey: (product: Product) => string = (p) => p.categoryId,
): HomeCuratedCollections {
  const published = products.filter((p) => p.isPublished);

  const byNewest = [...published].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  const byBestSeller = [...published].sort((a, b) => {
    const aFlag = a.tags.includes('bestseller') ? 1 : 0;
    const bFlag = b.tags.includes('bestseller') ? 1 : 0;
    if (aFlag !== bFlag) return bFlag - aFlag;
    return b.rating - a.rating;
  });

  const byDiscount = [...published]
    .filter((p) => p.discountPricePoisha !== null && p.discountPricePoisha < p.basePricePoisha)
    .sort((a, b) => {
      const aPct = (a.basePricePoisha - (a.discountPricePoisha ?? a.basePricePoisha)) / a.basePricePoisha;
      const bPct = (b.basePricePoisha - (b.discountPricePoisha ?? b.basePricePoisha)) / b.basePricePoisha;
      return bPct - aPct;
    });

  return {
    newArrivals: pickDiverse(byNewest, limit, getGroupKey),
    bestSellers: pickDiverse(byBestSeller, limit, getGroupKey),
    offers: pickDiverse(byDiscount, limit, getGroupKey),
  };
}
