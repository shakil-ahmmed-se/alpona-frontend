/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  OrderFulfillmentStatus,
  PaymentProviderCode,
  type Order,
} from '../../shared/types/domain';

export type PaymentChannelId = 'cod' | 'bkash' | 'nagad' | 'card';

export interface PaymentChannelOption {
  id: PaymentChannelId;
  providerCode: PaymentProviderCode;
  channelHint: 'cod' | 'bkash' | 'nagad' | 'card';
  titleEn: string;
  titleBn: string;
  descEn: string;
  descBn: string;
  accentClass: string;
}

export const PAYMENT_CHANNELS: ReadonlyArray<PaymentChannelOption> = [
  {
    id: 'bkash',
    providerCode: PaymentProviderCode.Bkash,
    channelHint: 'bkash',
    titleEn: 'bKash',
    titleBn: 'বিকাশ',
    descEn: 'Instant mobile wallet checkout (Sandbox)',
    descBn: 'তাৎক্ষণিক মোবাইল ওয়ালেট পেমেন্ট (স্যান্ডবক্স)',
    accentClass: 'bg-[#D12053]',
  },
  {
    id: 'nagad',
    providerCode: PaymentProviderCode.SslCommerz,
    channelHint: 'nagad',
    titleEn: 'Nagad',
    titleBn: 'নগদ',
    descEn: 'Fast Nagad wallet payment via SSLCommerz (Sandbox)',
    descBn: 'SSLCommerz এর মাধ্যমে দ্রুত নগদ পেমেন্ট (স্যান্ডবক্স)',
    accentClass: 'bg-[#EA580C]',
  },
  {
    id: 'card',
    providerCode: PaymentProviderCode.SslCommerz,
    channelHint: 'card',
    titleEn: 'Card (Visa / Mastercard / Nexus)',
    titleBn: 'কার্ড (ভিসা / মাস্টারকার্ড / নেক্সাস)',
    descEn: 'Debit & credit card payment via SSLCommerz (Sandbox)',
    descBn: 'SSLCommerz এর মাধ্যমে ডেবিট ও ক্রেডিট কার্ড (স্যান্ডবক্স)',
    accentClass: 'bg-stone-900',
  },
  {
    id: 'cod',
    providerCode: PaymentProviderCode.Cod,
    channelHint: 'cod',
    titleEn: 'Cash on Delivery (COD)',
    titleBn: 'ক্যাশ অন ডেলিভারি (COD)',
    descEn: 'Pay cash after inspecting your parcel at delivery',
    descBn: 'পার্সেল যাচাই করে ডেলিভারির সময় নগদ মূল্য পরিশোধ',
    accentClass: 'bg-teal-700',
  },
];

/**
 * Normalizes common Bangladesh mobile inputs into 11-digit local format (01XXXXXXXXX).
 * Examples: "+8801711-223344" -> "01711223344", "88 01811223344" -> "01811223344".
 */
export function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith('00880') && digits.length === 15) {
    return digits.slice(4);
  }
  return digits;
}

/**
 * Customers and guests can self-cancel orders only before courier dispatch.
 */
export function canCustomerCancelOrder(status: OrderFulfillmentStatus): boolean {
  return (
    status === OrderFulfillmentStatus.Pending ||
    status === OrderFulfillmentStatus.Confirmed ||
    status === OrderFulfillmentStatus.Packed
  );
}

export const CANCEL_REASONS: ReadonlyArray<{ id: string; labelEn: string; labelBn: string }> = [
  { id: 'changed_mind', labelEn: 'Changed my mind', labelBn: 'সিদ্ধান্ত পরিবর্তন করেছি' },
  {
    id: 'wrong_variant',
    labelEn: 'Ordered wrong size or color',
    labelBn: 'ভুল সাইজ বা রঙ অর্ডার করেছি',
  },
  {
    id: 'delivery_time',
    labelEn: 'Delivery takes too long',
    labelBn: 'ডেলিভারিতে বেশি সময় লাগছে',
  },
  { id: 'better_price', labelEn: 'Found a better price', labelBn: 'অন্য কোথাও কম দামে পেয়েছি' },
  { id: 'other', labelEn: 'Other reason', labelBn: 'অন্যান্য কারণ' },
];

export const GUEST_ORDERS_STORAGE_KEY = 'alpona_recent_orders_v1';
const MAX_GUEST_ORDERS = 10;

export interface RecentOrderHistoryItem {
  orderNumber: string;
  phone: string;
  grandTotalPoisha: number;
  fulfillmentStatus: string;
  paymentStatus: string;
  paymentMethod: PaymentProviderCode;
  createdAt: string;
  itemCount: number;
  source: 'guest' | 'account';
}

export function loadGuestOrderHistory(storage?: Storage): RecentOrderHistoryItem[] {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return [];
  try {
    const raw = target.getItem(GUEST_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is RecentOrderHistoryItem =>
        Boolean(
          entry &&
            typeof entry.orderNumber === 'string' &&
            typeof entry.phone === 'string' &&
            typeof entry.grandTotalPoisha === 'number',
        ),
    );
  } catch {
    return [];
  }
}

export function saveGuestOrderEntry(order: Order, storage?: Storage): RecentOrderHistoryItem[] {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const entry: RecentOrderHistoryItem = {
    orderNumber: order.orderNumber,
    phone: order.shippingAddress.phone,
    grandTotalPoisha: order.grandTotalPoisha,
    fulfillmentStatus: order.fulfillmentStatus,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    createdAt: order.createdAt,
    itemCount: order.items.reduce((sum, item) => sum + item.qty, 0),
    source: 'guest',
  };

  const current = loadGuestOrderHistory(target);
  const next = [
    entry,
    ...current.filter((item) => item.orderNumber !== entry.orderNumber),
  ].slice(0, MAX_GUEST_ORDERS);

  if (target) {
    try {
      target.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function clearGuestOrderHistory(storage?: Storage): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(GUEST_ORDERS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Deduplicates signed-in customer orders with locally saved guest orders, newest first.
 */
export function mergeOrderHistory(
  accountOrders: ReadonlyArray<Order>,
  guestEntries: ReadonlyArray<RecentOrderHistoryItem>,
  limit = 6,
): RecentOrderHistoryItem[] {
  const map = new Map<string, RecentOrderHistoryItem>();

  for (const ord of accountOrders) {
    map.set(ord.orderNumber, {
      orderNumber: ord.orderNumber,
      phone: ord.shippingAddress.phone,
      grandTotalPoisha: ord.grandTotalPoisha,
      fulfillmentStatus: ord.fulfillmentStatus,
      paymentStatus: ord.paymentStatus,
      paymentMethod: ord.paymentMethod,
      createdAt: ord.createdAt,
      itemCount: ord.items.reduce((sum, item) => sum + item.qty, 0),
      source: 'account',
    });
  }

  for (const entry of guestEntries) {
    if (!map.has(entry.orderNumber)) {
      map.set(entry.orderNumber, entry);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}

export function getPaymentChannelOption(id: PaymentChannelId): PaymentChannelOption {
  return PAYMENT_CHANNELS.find((c) => c.id === id) ?? PAYMENT_CHANNELS[0];
}
