import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLineTotalPoisha,
  calculateOrderTotals,
  calculatePercentPoisha,
  formatBdt,
  fromPoisha,
  toBanglaDigits,
  toPoisha,
} from './money';

test('poisha conversion avoids floating-point drift', () => {
  assert.equal(toPoisha(1250), 125000);
  assert.equal(toPoisha(19.99), 1999);
  assert.equal(fromPoisha(125000), 1250);
});

test('formats BDT in English and Bangla numerals with South Asian grouping', () => {
  assert.equal(formatBdt(125000, 'en'), '৳1,250');
  assert.equal(formatBdt(12500000, 'en'), '৳1,25,000');
  assert.equal(formatBdt(125000, 'bn'), '৳১,২৫০');
  assert.equal(formatBdt(125050, 'en'), '৳1,250.50');
  assert.equal(toBanglaDigits('01711223344'), '০১৭১১২২৩৩৪৪');
});

test('calculates line totals, half-up discounts, VAT, and grand total in integer poisha', () => {
  const line1 = calculateLineTotalPoisha(toPoisha(1200), 2);
  const line2 = calculateLineTotalPoisha(toPoisha(850), 1);
  const subtotal = line1 + line2; // 325000 poisha (3250 BDT)
  const discount = calculatePercentPoisha(subtotal, 10); // 32500 poisha (325 BDT)

  const totals = calculateOrderTotals({
    lineTotalsPoisha: [line1, line2],
    discountPoisha: discount,
    vatRatePercent: 5,
    deliveryFeePoisha: toPoisha(60),
  });

  assert.equal(totals.subtotalPoisha, 325000);
  assert.equal(totals.discountPoisha, 32500);
  assert.equal(totals.taxablePoisha, 292500);
  assert.equal(totals.vatPoisha, 14625);
  assert.equal(totals.deliveryFeePoisha, 6000);
  assert.equal(totals.grandTotalPoisha, 313125);
});
