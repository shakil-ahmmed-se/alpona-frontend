/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Locale, Poisha } from '../types/domain';

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toPoisha(bdt: number): Poisha {
  if (!Number.isFinite(bdt)) {
    throw new Error('Invalid BDT amount');
  }
  return Math.round(bdt * 100);
}

export function fromPoisha(poisha: Poisha): number {
  if (!Number.isInteger(poisha)) {
    throw new Error(`Poisha must be an integer, got ${poisha}`);
  }
  return poisha / 100;
}

export function toBanglaDigits(input: string): string {
  return input.replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats integer poisha as BDT using South Asian grouping (e.g. 1,25,000).
 * Whole Taka amounts omit `.00`; fractional poisha display 2 decimals.
 */
export function formatBdt(poisha: Poisha, locale: Locale = 'en'): string {
  if (!Number.isInteger(poisha)) {
    throw new Error(`Poisha must be an integer, got ${poisha}`);
  }
  const negative = poisha < 0;
  const absPoisha = Math.abs(poisha);
  const hasRemainder = absPoisha % 100 !== 0;
  const takaValue = absPoisha / 100;

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasRemainder ? 2 : 0,
    maximumFractionDigits: hasRemainder ? 2 : 0,
  }).format(takaValue);

  const localized = locale === 'bn' ? toBanglaDigits(formatted) : formatted;
  return `${negative ? '-' : ''}৳${localized}`;
}

export function calculateLineTotalPoisha(unitPricePoisha: Poisha, qty: number): Poisha {
  if (!Number.isInteger(unitPricePoisha) || unitPricePoisha < 0) {
    throw new Error('unitPricePoisha must be a non-negative integer');
  }
  if (!Number.isInteger(qty) || qty < 0) {
    throw new Error('qty must be a non-negative integer');
  }
  return unitPricePoisha * qty;
}

/**
 * Half-up rounding to nearest integer poisha for percentage discounts.
 */
export function calculatePercentPoisha(basePoisha: Poisha, percent: number): Poisha {
  if (!Number.isInteger(basePoisha) || basePoisha < 0) {
    throw new Error('basePoisha must be a non-negative integer');
  }
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new Error('percent must be between 0 and 100');
  }
  return Math.round((basePoisha * percent) / 100);
}

export interface OrderTotalsInput {
  lineTotalsPoisha: Poisha[];
  discountPoisha: Poisha;
  vatRatePercent: number;
  deliveryFeePoisha: Poisha;
}

export interface OrderTotalsResult {
  subtotalPoisha: Poisha;
  discountPoisha: Poisha;
  taxablePoisha: Poisha;
  vatPoisha: Poisha;
  deliveryFeePoisha: Poisha;
  grandTotalPoisha: Poisha;
}

export function calculateOrderTotals(input: OrderTotalsInput): OrderTotalsResult {
  const subtotalPoisha = input.lineTotalsPoisha.reduce((acc, val) => {
    if (!Number.isInteger(val) || val < 0) {
      throw new Error('Line total must be a non-negative integer poisha');
    }
    return acc + val;
  }, 0);

  const clampedDiscount = Math.min(Math.max(0, input.discountPoisha), subtotalPoisha);
  const taxablePoisha = subtotalPoisha - clampedDiscount;
  const vatPoisha = calculatePercentPoisha(taxablePoisha, input.vatRatePercent);
  const deliveryFeePoisha = Math.max(0, input.deliveryFeePoisha);
  const grandTotalPoisha = taxablePoisha + vatPoisha + deliveryFeePoisha;

  return {
    subtotalPoisha,
    discountPoisha: clampedDiscount,
    taxablePoisha,
    vatPoisha,
    deliveryFeePoisha,
    grandTotalPoisha,
  };
}
