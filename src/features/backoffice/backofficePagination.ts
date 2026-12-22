/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Locale, Outlet } from '../../shared/types/domain';

export interface PaginationResult<T> {
  slice: T[];
  page: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  total: number;
}

export function paginateItems<T>(
  items: ReadonlyArray<T>,
  requestedPage: number,
  pageSize: number,
): PaginationResult<T> {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const start = (page - 1) * safePageSize;
  const slice = items.slice(start, start + safePageSize);
  return {
    slice,
    page,
    totalPages,
    startIndex: total === 0 ? 0 : start + 1,
    endIndex: Math.min(total, start + slice.length),
    total,
  };
}

export function formatOutletNames(
  outletIds: ReadonlyArray<string>,
  outlets: ReadonlyArray<Outlet>,
  locale: Locale = 'en',
): string {
  if (outletIds.length === 0) return '—';
  const map = new Map(outlets.map((o) => [o.id, locale === 'bn' ? o.nameBn : o.nameEn]));
  return outletIds.map((id) => map.get(id) ?? id).join(', ');
}
