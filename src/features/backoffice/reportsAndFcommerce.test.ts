/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CourierPartner,
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentProviderCode,
  type Category,
  type Order,
  type Outlet,
  type Product,
  type Shipment,
  type Variant,
} from '../../shared/types/domain';
import {
  buildDetailedReport,
  buildFcommerceQuoteMessage,
  formatReportCsv,
} from './reportsAndFcommerce';

test('buildDetailedReport computes paid revenue, estimated margin, COD pending, and CSV with UTF-8 BOM', () => {
  const now = Date.parse('2026-12-10T12:00:00.000Z');
  const categories: Category[] = [
    {
      id: 'cat-panjabi',
      slug: 'panjabi',
      nameEn: 'Panjabi',
      nameBn: 'পাঞ্জাবি',
      parentId: 'cat-men',
      sortOrder: 1,
    },
  ];
  const outlets: Outlet[] = [
    {
      id: 'out-dhn',
      code: 'DHN',
      invoicePrefix: 'DHN',
      nameEn: 'Dhanmondi Flagship',
      nameBn: 'ধানমন্ডি',
      division: 'Dhaka',
      district: 'Dhaka',
      address: 'Road 27',
      phone: '01711000001',
      hours: '10am-10pm',
      isActive: true,
    },
  ];
  const products: Product[] = [
    {
      id: 'prod-1',
      categoryId: 'cat-panjabi',
      slug: 'royal-cotton-panjabi',
      nameEn: 'Royal, Cotton "Jamdani" Panjabi',
      nameBn: 'রয়্যাল পাঞ্জাবি',
      brand: 'Alpona',
      fabric: 'Pure Cotton',
      descriptionEn: 'Handloom finish',
      descriptionBn: 'হ্যান্ডলুম',
      basePricePoisha: 250000,
      discountPricePoisha: 200000,
      rating: 4.9,
      tags: ['eid'],
      isPublished: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ];
  const variants: Variant[] = [
    {
      id: 'var-1',
      productId: 'prod-1',
      sku: 'ALP-01-NVY-M',
      colorName: 'Navy',
      colorHex: '#1E293B',
      size: 'M',
      priceOverridePoisha: null,
      costPoisha: 110000,
    },
  ];

  const baseShipping = {
    recipientName: 'Nadia',
    phone: '01712345678',
    division: 'Dhaka',
    district: 'Dhaka',
    upazila: 'Dhanmondi',
    streetLine: 'Road 9/A',
  };

  const orders: Order[] = [
    {
      id: 'ord-paid',
      orderNumber: 'ALP-2026-1001',
      idempotencyKey: 'k1',
      outletId: 'out-dhn',
      customerId: 'cust-1',
      staffId: null,
      channel: OrderChannel.Facebook,
      utmSource: null,
      deliveryMethod: DeliveryMethod.HomeDelivery,
      deliveryZoneId: 'zone-dhaka',
      shippingAddress: baseShipping,
      deliveryNotes: '',
      paymentMethod: PaymentProviderCode.Bkash,
      paymentStatus: OrderPaymentStatus.Paid,
      fulfillmentStatus: OrderFulfillmentStatus.Delivered,
      subtotalPoisha: 400000,
      discountPoisha: 0,
      vatPoisha: 20000,
      deliveryFeePoisha: 6000,
      grandTotalPoisha: 426000,
      couponCode: null,
      reservationExpiresAt: null,
      items: [
        {
          id: 'oi-1',
          orderId: 'ord-paid',
          variantId: 'var-1',
          sku: 'ALP-01-NVY-M',
          productName: 'Royal, Cotton "Jamdani" Panjabi',
          colorName: 'Navy',
          size: 'M',
          qty: 2,
          unitPricePoisha: 200000,
          lineTotalPoisha: 400000,
        },
      ],
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
    },
    {
      id: 'ord-cod',
      orderNumber: 'ALP-2026-1002',
      idempotencyKey: 'k2',
      outletId: 'out-dhn',
      customerId: 'cust-2',
      staffId: null,
      channel: OrderChannel.Whatsapp,
      utmSource: null,
      deliveryMethod: DeliveryMethod.HomeDelivery,
      deliveryZoneId: 'zone-dhaka',
      shippingAddress: baseShipping,
      deliveryNotes: '',
      paymentMethod: PaymentProviderCode.Cod,
      paymentStatus: OrderPaymentStatus.CodPending,
      fulfillmentStatus: OrderFulfillmentStatus.Shipped,
      subtotalPoisha: 200000,
      discountPoisha: 0,
      vatPoisha: 10000,
      deliveryFeePoisha: 6000,
      grandTotalPoisha: 216000,
      couponCode: null,
      reservationExpiresAt: null,
      items: [
        {
          id: 'oi-2',
          orderId: 'ord-cod',
          variantId: 'var-1',
          sku: 'ALP-01-NVY-M',
          productName: 'Royal, Cotton "Jamdani" Panjabi',
          colorName: 'Navy',
          size: 'M',
          qty: 1,
          unitPricePoisha: 200000,
          lineTotalPoisha: 200000,
        },
      ],
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
    },
  ];

  const shipments: Shipment[] = [
    {
      id: 'ship-1',
      orderId: 'ord-cod',
      courierPartner: CourierPartner.Pathao,
      consignmentId: 'PATHAO-50001',
      trackingStatus: 'Booked · In Transit',
      codAmountPoisha: 216000,
      codReconciled: false,
      createdAt: '2026-12-09T12:00:00.000Z',
    },
  ];

  const report = buildDetailedReport({
    orders,
    products,
    variants,
    categories,
    outlets,
    shipments,
    rangeDays: 30,
    referenceNowMs: now,
  });

  assert.equal(report.totalOrders, 2);
  assert.equal(report.paidRevenuePoisha, 426000);
  assert.equal(report.estimatedCogsPoisha, 220000);
  assert.equal(report.grossMarginPoisha, 206000);
  assert.equal(report.codPendingPoisha, 216000);
  assert.equal(report.pendingCodShipmentsCount, 1);
  assert.equal(report.reconciledCodShipmentsCount, 0);
  assert.equal(report.topSkus[0].unitsSold, 3);
  assert.equal(report.categoryRows[0].categoryName, 'Panjabi');

  const csv = formatReportCsv(report);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Royal, Cotton ""Jamdani"" Panjabi"'));
  assert.ok(csv.includes('Dhanmondi Flagship'));
});

test('buildFcommerceQuoteMessage creates shareable deep-link query and formatted BDT pricing', () => {
  const product: Product = {
    id: 'prod-2',
    categoryId: 'cat-kurtis',
    slug: 'emerald-linen-kurti',
    nameEn: 'Emerald Linen Kurti',
    nameBn: 'এমেরাল্ড লিনেন কুর্তি',
    brand: 'Alpona',
    fabric: 'Linen Blend',
    descriptionEn: 'Breathable summer weave',
    descriptionBn: 'আরামদায়ক',
    basePricePoisha: 185000,
    discountPricePoisha: 155000,
    rating: 4.7,
    tags: ['summer'],
    isPublished: true,
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  const quote = buildFcommerceQuoteMessage({
    baseOrigin: 'https://shop.alpona.bd',
    product,
    colorName: 'Emerald',
    size: 'L',
    sku: 'ALP-11-EME-L',
    availableStock: 7,
    outletName: 'Dhanmondi Flagship',
  });

  const parsed = new URL(quote.shareUrl);
  assert.equal(parsed.searchParams.get('product'), 'emerald-linen-kurti');
  assert.equal(parsed.searchParams.get('color'), 'Emerald');
  assert.equal(parsed.searchParams.get('size'), 'L');
  assert.ok(quote.message.includes('ALP-11-EME-L'));
  assert.ok(quote.message.includes('1,550'));
  assert.ok(quote.message.includes('7 pcs ready'));
});
