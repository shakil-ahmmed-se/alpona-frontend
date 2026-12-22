/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Outlet } from '../../shared/types/domain';
import { formatOutletNames, paginateItems } from './backofficePagination';

const SAMPLE_OUTLETS: Outlet[] = [
  {
    id: 'out-dhn',
    code: 'DHK-DHN',
    invoicePrefix: 'OUT01',
    nameEn: 'Dhaka – Dhanmondi Flagship',
    nameBn: 'ঢাকা – ধানমন্ডি ফ্ল্যাগশিপ',
    division: 'Dhaka',
    district: 'Dhaka',
    address: 'House 42',
    phone: '01711000101',
    hours: '10-9',
    isActive: true,
  },
  {
    id: 'out-utr',
    code: 'DHK-UTR',
    invoicePrefix: 'OUT02',
    nameEn: 'Dhaka – Uttara Sector 11',
    nameBn: 'ঢাকা – উত্তরা সেক্টর ১১',
    division: 'Dhaka',
    district: 'Dhaka',
    address: 'Plot 19',
    phone: '01711000102',
    hours: '10-9',
    isActive: true,
  },
];

describe('backofficePagination', () => {
  it('paginates lists cleanly and clamps out-of-range page numbers', () => {
    const items = Array.from({ length: 45 }, (_, i) => i + 1);
    const p1 = paginateItems(items, 1, 20);
    assert.equal(p1.totalPages, 3);
    assert.equal(p1.startIndex, 1);
    assert.equal(p1.endIndex, 20);
    assert.equal(p1.slice.length, 20);

    const p3 = paginateItems(items, 99, 20);
    assert.equal(p3.page, 3);
    assert.equal(p3.startIndex, 41);
    assert.equal(p3.endIndex, 45);
    assert.deepEqual(p3.slice, [41, 42, 43, 44, 45]);

    const empty = paginateItems([], 1, 20);
    assert.equal(empty.total, 0);
    assert.equal(empty.totalPages, 1);
    assert.equal(empty.startIndex, 0);
    assert.equal(empty.endIndex, 0);
  });

  it('formats outlet IDs into bilingual outlet names with fallback', () => {
    assert.equal(
      formatOutletNames(['out-dhn', 'out-utr'], SAMPLE_OUTLETS, 'en'),
      'Dhaka – Dhanmondi Flagship, Dhaka – Uttara Sector 11',
    );
    assert.equal(
      formatOutletNames(['out-dhn'], SAMPLE_OUTLETS, 'bn'),
      'ঢাকা – ধানমন্ডি ফ্ল্যাগশিপ',
    );
    assert.equal(formatOutletNames(['unknown-id'], SAMPLE_OUTLETS, 'en'), 'unknown-id');
    assert.equal(formatOutletNames([], SAMPLE_OUTLETS, 'en'), '—');
  });
});
