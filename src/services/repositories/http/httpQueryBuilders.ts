/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { OrderFilterParams, ProductFilterParams } from '../interfaces';

export function buildProductListQuery(params: ProductFilterParams): string {
  const qs = new URLSearchParams();
  if (params.categorySlug && params.categorySlug !== 'all') {
    qs.set('category', params.categorySlug);
  }
  if (params.color && params.color !== 'all') {
    qs.set('color', params.color);
  }
  if (params.size && params.size !== 'all') {
    qs.set('size', params.size);
  }
  if (params.inStockOnly) {
    qs.set('inStockOnly', 'true');
  }
  if (params.discountedOnly) {
    qs.set('discountedOnly', 'true');
  }
  if (typeof params.minPricePoisha === 'number' && Number.isFinite(params.minPricePoisha)) {
    qs.set('minPricePoisha', String(Math.max(0, Math.round(params.minPricePoisha))));
  }
  if (typeof params.maxPricePoisha === 'number' && Number.isFinite(params.maxPricePoisha)) {
    qs.set('maxPricePoisha', String(Math.max(0, Math.round(params.maxPricePoisha))));
  }
  if (params.sort) {
    qs.set('sort', params.sort);
  }
  if (params.query && params.query.trim()) {
    qs.set('q', params.query.trim());
  }
  if (typeof params.page === 'number' && Number.isFinite(params.page) && params.page >= 1) {
    qs.set('page', String(Math.floor(params.page)));
  }
  if (
    typeof params.pageSize === 'number' &&
    Number.isFinite(params.pageSize) &&
    params.pageSize >= 1
  ) {
    qs.set('pageSize', String(Math.floor(params.pageSize)));
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export function buildOrderListQuery(filters?: OrderFilterParams): string {
  const qs = new URLSearchParams();
  if (filters?.outletId && filters.outletId !== 'ALL') {
    qs.set('outletId', filters.outletId);
  }
  if (filters?.fulfillmentStatus) {
    qs.set('fulfillmentStatus', filters.fulfillmentStatus);
  }
  if (filters?.channel) {
    qs.set('channel', filters.channel);
  }
  if (filters?.query && filters.query.trim()) {
    qs.set('q', filters.query.trim());
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export function buildOutletScopeQuery(outletId?: string): string {
  if (!outletId || outletId === 'ALL') return '';
  return `?outletId=${encodeURIComponent(outletId)}`;
}
