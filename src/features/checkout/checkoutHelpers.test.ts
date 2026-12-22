/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCustomerCancelOrder,
  clearGuestOrderHistory,
  getPaymentChannelOption,
  loadGuestOrderHistory,
  mergeOrderHistory,
  normalizeBdPhone,
  PAYMENT_CHANNELS,
  saveGuestOrderEntry,
} from './checkoutHelpers';
import {
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentProviderCode,
  type Order,
} from '../../shared/types/domain';

function makeMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

function makeOrder(orderNumber: string, phone: string, createdAt: string): Order {
  const id = `ord-${orderNumber}`;
  return {
    id,
    orderNumber,
    idempotencyKey: `idem-${orderNumber}`,
    customerId: 'cust-1',
    staffId: null,
    outletId: 'out-dhn',
    channel: OrderChannel.Web,
    utmSource: null,
    deliveryMethod: DeliveryMethod.HomeDelivery,
    deliveryZoneId: 'zone-dhaka',
    shippingAddress: {
      recipientName: 'Rahim',
      phone,
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      streetLine: 'House 12',
    },
    deliveryNotes: '',
    paymentMethod: PaymentProviderCode.Bkash,
    paymentStatus: OrderPaymentStatus.Paid,
    fulfillmentStatus: OrderFulfillmentStatus.Confirmed,
    items: [
      {
        id: 'line-1',
        orderId: id,
        variantId: 'var-1',
        sku: 'SKU-1',
        productName: 'Cotton Panjabi',
        colorName: 'Navy',
        size: 'M',
        unitPricePoisha: 200000,
        qty: 2,
        lineTotalPoisha: 400000,
      },
    ],
    subtotalPoisha: 400000,
    discountPoisha: 0,
    couponCode: null,
    vatPoisha: 30000,
    deliveryFeePoisha: 0,
    grandTotalPoisha: 430000,
    reservationExpiresAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}

test('normalizeBdPhone strips formatting and +88 country code', () => {
  assert.equal(normalizeBdPhone('01711-223344'), '01711223344');
  assert.equal(normalizeBdPhone('+8801711 223344'), '01711223344');
  assert.equal(normalizeBdPhone('008801812345678'), '01812345678');
  assert.equal(normalizeBdPhone('01911223344'), '01911223344');
});

test('canCustomerCancelOrder only allows pre-dispatch statuses', () => {
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Pending), true);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Confirmed), true);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Packed), true);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Shipped), false);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Delivered), false);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Cancelled), false);
  assert.equal(canCustomerCancelOrder(OrderFulfillmentStatus.Returned), false);
});

test('PAYMENT_CHANNELS exposes cod, bkash, nagad, and card mapped cleanly to backend providers', () => {
  assert.deepEqual(
    PAYMENT_CHANNELS.map((c) => c.id),
    ['bkash', 'nagad', 'card', 'cod'],
  );
  assert.equal(getPaymentChannelOption('nagad').providerCode, PaymentProviderCode.SslCommerz);
  assert.equal(getPaymentChannelOption('card').providerCode, PaymentProviderCode.SslCommerz);
  assert.equal(getPaymentChannelOption('bkash').providerCode, PaymentProviderCode.Bkash);
  assert.equal(getPaymentChannelOption('cod').providerCode, PaymentProviderCode.Cod);
});

test('guest order history persists, deduplicates, merges with account orders, and clears', () => {
  const storage = makeMemoryStorage();
  saveGuestOrderEntry(makeOrder('ALP-2026-2001', '01711000001', '2026-12-10T10:00:00.000Z'), storage);
  saveGuestOrderEntry(makeOrder('ALP-2026-2002', '01711000001', '2026-12-12T10:00:00.000Z'), storage);
  saveGuestOrderEntry(makeOrder('ALP-2026-2001', '01711000001', '2026-12-15T10:00:00.000Z'), storage);

  const saved = loadGuestOrderHistory(storage);
  assert.equal(saved.length, 2);
  assert.equal(saved[0]?.orderNumber, 'ALP-2026-2001');
  assert.equal(saved[0]?.itemCount, 2);

  const merged = mergeOrderHistory(
    [makeOrder('ALP-2026-2002', '01711000001', '2026-12-14T10:00:00.000Z')],
    saved,
    5,
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((o) => o.orderNumber === 'ALP-2026-2002')?.source, 'account');
  assert.equal(merged.find((o) => o.orderNumber === 'ALP-2026-2001')?.source, 'guest');

  clearGuestOrderHistory(storage);
  assert.equal(loadGuestOrderHistory(storage).length, 0);
});
