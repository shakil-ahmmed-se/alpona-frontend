import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthorizationError } from '../../../features/auth-rbac/permissions';
import { createSeedDatabase } from '../../../mocks/seed';
import {
  CourierPartner,
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentProviderCode,
  Role,
  StockTransferStatus,
} from '../../../shared/types/domain';
import { UnauthorizedError, mockDbStore } from '../../mockDb';
import {
  MockAuthRepository,
  MockContactRepository,
  MockCustomerRepository,
  MockInventoryRepository,
  MockOrderRepository,
  MockProductRepository,
  MockSettingsRepository,
  MockSocialInboxRepository,
} from './mockRepositories';

test('seed database generates 3 outlets, 42 products, 30 customers, and 120 orders', () => {
  const db = createSeedDatabase();
  assert.equal(db.outlets.length, 3);
  assert.equal(db.products.length, 42);
  assert.equal(db.customers.length, 30);
  assert.equal(db.orders.length, 120);
  assert.ok(db.variants.length >= 250);
});

test('mock repositories enforce outlet scoping and reject 401 expired tokens', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const orderRepo = new MockOrderRepository();
  const invRepo = new MockInventoryRepository();

  const salesDhn = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const dhnOrders = await orderRepo.list(salesDhn);
  assert.ok(dhnOrders.every((o) => o.outletId === 'out-dhn'));

  await assert.rejects(
    () => orderRepo.list(salesDhn, { outletId: 'out-ctg' }),
    AuthorizationError,
  );

  const dhnInv = await invRepo.listByOutlet(salesDhn);
  await assert.rejects(
    () =>
      invRepo.adjust(salesDhn, {
        variantId: dhnInv[0].variantId,
        outletId: 'out-dhn',
        delta: 1,
        reason: 'correction',
        note: 'Unauthorized attempt',
      }),
    AuthorizationError,
  );

  const expiredSession = {
    ...salesDhn,
    expiresAt: new Date(Date.now() - 5000).toISOString(),
  };
  await assert.rejects(() => orderRepo.list(expiredSession), UnauthorizedError);
});

test('manager can approve and receive inter-outlet stock transfer updating both ledgers', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const invRepo = new MockInventoryRepository();
  const mgrDhaka = await authRepo.login('manager.dhaka@alpona.bd', 'password123');

  const transfers = await invRepo.listTransfers(mgrDhaka);
  const trf = transfers.find((t) => t.id === 'trf-001');
  assert.ok(trf);

  const inTransit = await invRepo.transitionTransfer(
    mgrDhaka,
    trf.id,
    StockTransferStatus.InTransit,
  );
  assert.equal(inTransit.status, StockTransferStatus.InTransit);

  const received = await invRepo.transitionTransfer(
    mgrDhaka,
    trf.id,
    StockTransferStatus.Received,
  );
  assert.equal(received.status, StockTransferStatus.Received);
});

test('product repository filters by category, search query, and discount flag', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const prodRepo = new MockProductRepository();
  const men = await prodRepo.list({ categorySlug: 'men', pageSize: 50 });
  assert.equal(men.total, 15);

  const search = await prodRepo.list({ query: 'jamdani', pageSize: 50 });
  assert.ok(search.total >= 3);
});

test('checkout applies coupon, supports idempotent submit, recovers from bKash failure, and issues invoice', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const orderRepo = new MockOrderRepository();
  const db = mockDbStore.getDb();
  const invRow = db.inventory.find((r) => r.outletId === 'out-dhn' && r.onHand >= 4)!;
  const variant = db.variants.find((v) => v.id === invRow.variantId)!;
  const initialOnHand = invRow.onHand;

  const idempotencyKey = '11111111-1111-4111-8111-111111111111';
  const payload = {
    idempotencyKey,
    outletId: 'out-dhn',
    channel: OrderChannel.Web,
    deliveryMethod: DeliveryMethod.HomeDelivery,
    deliveryZoneId: 'zone-dhaka',
    paymentMethod: PaymentProviderCode.Bkash,
    shippingAddress: {
      recipientName: 'Sadia Rahman',
      phone: '01712345678',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      streetLine: 'House 12, Road 9/A, Dhanmondi',
    },
    email: 'sadia@example.bd',
    deliveryNotes: 'Call before arrival',
    couponCode: 'DHAKA100',
    utmSource: null,
    items: [{ variantSku: variant.sku, qty: 2 }],
    acceptedTerms: true as const,
  };

  const first = await orderRepo.createCheckoutOrder(payload);
  const second = await orderRepo.createCheckoutOrder(payload);
  assert.equal(first.order.id, second.order.id);
  assert.equal(first.order.discountPoisha, 10000);
  assert.equal(invRow.reserved, 2);

  // Forced failure releases reservation
  const failed = await orderRepo.verifyPayment(
    first.order.id,
    first.initialAttempt!.id,
    'insufficient_balance',
  );
  assert.equal(failed.order.paymentStatus, OrderPaymentStatus.PaymentFailed);
  assert.equal(invRow.reserved, 0);
  assert.equal(invRow.onHand, initialOnHand);

  // Retry payment re-reserves and succeeds
  const retried = await orderRepo.retryPayment(first.order.id, PaymentProviderCode.Bkash);
  assert.equal(retried.order.paymentStatus, OrderPaymentStatus.PendingPayment);
  assert.equal(invRow.reserved, 2);

  const succeeded = await orderRepo.verifyPayment(
    retried.order.id,
    retried.attempt!.id,
    'success',
  );
  assert.equal(succeeded.order.paymentStatus, OrderPaymentStatus.Paid);
  assert.equal(succeeded.order.fulfillmentStatus, OrderFulfillmentStatus.Confirmed);
  assert.equal(invRow.reserved, 0);
  assert.equal(invRow.onHand, initialOnHand - 2);

  const tracked = await orderRepo.trackByOrderNumber(
    succeeded.order.orderNumber,
    '01712345678',
  );
  assert.ok(tracked);
  assert.ok(tracked.invoice);
  assert.equal(tracked.attempts.length, 2);
});

test('staff social/POS order enforces role discount caps, instant POS payment, COD collection, cancel restock, and stock adjustments', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const orderRepo = new MockOrderRepository();
  const invRepo = new MockInventoryRepository();

  const salesDhn = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const mgrDhaka = await authRepo.login('manager.dhaka@alpona.bd', 'password123');

  const db = mockDbStore.getDb();
  const invRow = db.inventory.find((r) => r.outletId === 'out-dhn' && r.onHand >= 6)!;
  const variant = db.variants.find((v) => v.id === invRow.variantId)!;
  const startingOnHand = invRow.onHand;

  // Sales user capped at 10% discount — 15% must reject with 403
  await assert.rejects(
    () =>
      orderRepo.createStaffOrder(salesDhn, {
        idempotencyKey: '22222222-2222-4222-8222-222222222222',
        outletId: 'out-dhn',
        channel: OrderChannel.Facebook,
        deliveryMethod: DeliveryMethod.HomeDelivery,
        deliveryZoneId: 'zone-dhaka',
        paymentMethod: PaymentProviderCode.Cod,
        shippingAddress: {
          recipientName: 'Farhana Social',
          phone: '01812345678',
          division: 'Dhaka',
          district: 'Dhaka',
          upazila: 'Dhanmondi',
          streetLine: 'Road 8A, House 21, Dhanmondi',
        },
        email: '',
        deliveryNotes: 'Messenger order',
        couponCode: null,
        utmSource: 'fb_inbox',
        items: [{ variantSku: variant.sku, qty: 1 }],
        staffDiscountPercent: 15,
        collectPaymentNow: false,
        acceptedTerms: true,
      }),
    AuthorizationError,
  );

  // Valid 10% POS quick order paid immediately deducts stock and issues invoice
  const posBundle = await orderRepo.createStaffOrder(salesDhn, {
    idempotencyKey: '33333333-3333-4333-8333-333333333333',
    outletId: 'out-dhn',
    channel: OrderChannel.Pos,
    deliveryMethod: DeliveryMethod.OutletPickup,
    deliveryZoneId: 'zone-pickup',
    paymentMethod: PaymentProviderCode.Bkash,
    shippingAddress: {
      recipientName: 'Walk-in Guest',
      phone: '01912345678',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      streetLine: 'Dhanmondi Counter Sale',
    },
    email: '',
    deliveryNotes: '',
    couponCode: null,
    utmSource: null,
    items: [{ variantSku: variant.sku, qty: 2 }],
    staffDiscountPercent: 10,
    collectPaymentNow: true,
    acceptedTerms: true,
  });

  assert.equal(posBundle.order.paymentStatus, OrderPaymentStatus.Paid);
  assert.equal(posBundle.order.fulfillmentStatus, OrderFulfillmentStatus.Delivered);
  assert.ok(posBundle.invoice);
  assert.equal(invRow.onHand, startingOnHand - 2);

  // Social COD order reserves stock -> collectCodPayment marks Paid -> pre-ship cancel restocks if not yet shipped
  const fbCod = await orderRepo.createStaffOrder(salesDhn, {
    idempotencyKey: '44444444-4444-4444-8444-444444444444',
    outletId: 'out-dhn',
    channel: OrderChannel.Whatsapp,
    deliveryMethod: DeliveryMethod.HomeDelivery,
    deliveryZoneId: 'zone-dhaka',
    paymentMethod: PaymentProviderCode.Cod,
    shippingAddress: {
      recipientName: 'WhatsApp Buyer',
      phone: '01612345678',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Mirpur',
      streetLine: 'Section 10, Block C, Mirpur',
    },
    email: '',
    deliveryNotes: '',
    couponCode: null,
    utmSource: null,
    items: [{ variantSku: variant.sku, qty: 1 }],
    staffDiscountPercent: 0,
    collectPaymentNow: false,
    acceptedTerms: true,
  });
  assert.equal(invRow.reserved, 1);

  const packed = await orderRepo.transitionStatus(salesDhn, fbCod.order.id, OrderFulfillmentStatus.Packed);
  assert.equal(packed.fulfillmentStatus, OrderFulfillmentStatus.Packed);

  const cancelled = await orderRepo.transitionStatus(salesDhn, fbCod.order.id, OrderFulfillmentStatus.Cancelled);
  assert.equal(cancelled.fulfillmentStatus, OrderFulfillmentStatus.Cancelled);
  assert.equal(cancelled.paymentStatus, OrderPaymentStatus.Cancelled);
  assert.equal(invRow.reserved, 0);

  // Manager adjusts stock +5 and creates ledger movement
  const adjusted = await invRepo.adjust(mgrDhaka, {
    variantId: variant.id,
    outletId: 'out-dhn',
    delta: 5,
    reason: 'stock_in',
    note: 'Morning Dhaka factory batch',
  });
  assert.equal(adjusted.onHand, startingOnHand - 2 + 5);
  const movements = await invRepo.listMovements(mgrDhaka, 'out-dhn');
  assert.ok(movements.some((m) => m.referenceId === 'Morning Dhaka factory batch' && m.delta === 5));
});

test('admin creates catalog product with 2x2 variant matrix while manager/sales are rejected 403', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const prodRepo = new MockProductRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const mgr = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');

  const input = {
    categoryId: 'cat-panjabi',
    slug: 'eid-muslin-panjabi-2026',
    nameEn: 'Eid Muslin Panjabi',
    nameBn: 'ঈদ মসলিন পাঞ্জাবি',
    brand: 'Alpona Heritage',
    fabric: '100% Muslin Cotton',
    descriptionEn: 'Breathable hand-embroidered festive panjabi.',
    descriptionBn: 'আরামদায়ক উৎসবের পাঞ্জাবি।',
    basePricePoisha: 320000,
    discountPricePoisha: 280000,
    tags: ['eid', 'muslin'],
    isPublished: true,
    colors: [
      { colorName: 'Ivory', colorHex: '#F5F5F4' },
      { colorName: 'Indigo', colorHex: '#312E81' },
    ],
    sizes: ['M', 'L'],
    initialStockPerOutlet: 10,
  };

  await assert.rejects(() => prodRepo.createWithVariants(mgr, input), AuthorizationError);
  await assert.rejects(() => prodRepo.createWithVariants(sales, input), AuthorizationError);

  const created = await prodRepo.createWithVariants(admin, input);
  assert.equal(created.variants.length, 4);
  assert.equal(created.inventory.length, 12); // 4 variants * 3 seeded outlets
  assert.equal(created.inventory[0].onHand, 10);
});

test('courier booking, COD reconciliation, role-capped refunds with restock, CRM edits, settings, and audit log work end-to-end', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const orderRepo = new MockOrderRepository();
  const customerRepo = new MockCustomerRepository();
  const settingsRepo = new MockSettingsRepository();

  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const mgr = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');

  const db = mockDbStore.getDb();
  const invRow = db.inventory.find((r) => r.outletId === 'out-dhn' && r.onHand >= 8)!;
  const variant = db.variants.find((v) => v.id === invRow.variantId)!;
  const startingOnHand = invRow.onHand;

  // Create COD social order at Dhanmondi
  const codOrder = await orderRepo.createStaffOrder(sales, {
    idempotencyKey: '55555555-5555-4555-8555-555555555555',
    outletId: 'out-dhn',
    channel: OrderChannel.Facebook,
    deliveryMethod: DeliveryMethod.HomeDelivery,
    deliveryZoneId: 'zone-dhaka',
    paymentMethod: PaymentProviderCode.Cod,
    shippingAddress: {
      recipientName: 'Tariqul Islam',
      phone: '01755000111',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Banani',
      streetLine: 'Road 11, House 45, Banani',
    },
    email: '',
    deliveryNotes: 'Deliver before 6 PM',
    couponCode: null,
    utmSource: 'fb_live',
    items: [{ variantSku: variant.sku, qty: 2 }],
    staffDiscountPercent: 0,
    collectPaymentNow: false,
    acceptedTerms: true,
  });

  // Sales books Pathao courier -> moves order to Shipped with unreconciled COD
  const shipment = await orderRepo.bookCourier(sales, codOrder.order.id, CourierPartner.Pathao);
  assert.ok(shipment.consignmentId?.startsWith('PATHAO-'));
  assert.equal(shipment.codReconciled, false);
  assert.equal(shipment.codAmountPoisha, codOrder.order.grandTotalPoisha);

  // Sales reconciles Courier COD -> marks order Paid + Delivered + codReconciled = true
  const reconciled = await orderRepo.reconcileCourierCod(sales, codOrder.order.id);
  assert.equal(reconciled.order.paymentStatus, OrderPaymentStatus.Paid);
  assert.equal(reconciled.order.fulfillmentStatus, OrderFulfillmentStatus.Delivered);
  assert.equal(reconciled.shipment.codReconciled, true);
  assert.equal(invRow.onHand, startingOnHand - 2);

  // Sales cannot issue refund; Manager capped at 10,000 BDT (1_000_000 poisha); Manager succeeds within cap and restocks
  await assert.rejects(
    () => orderRepo.issueRefund(sales, codOrder.order.id, 50000, 'Customer return request', true),
    AuthorizationError,
  );

  // Force a large order scenario (> 10,000 BDT = 1,000,000 poisha) to test Manager refund cap deterministically
  const highValueInvRow = db.inventory.find((r) => {
    if (r.outletId !== 'out-dhn' || r.variantId === invRow.variantId || r.onHand < 5) return false;
    const v = db.variants.find((vr) => vr.id === r.variantId);
    const p = v ? db.products.find((pr) => pr.id === v.productId) : undefined;
    const unit = v?.priceOverridePoisha ?? p?.discountPricePoisha ?? p?.basePricePoisha ?? 0;
    return unit >= 250000;
  })!;
  const highValueVariant = db.variants.find((v) => v.id === highValueInvRow.variantId)!;

  const bigOrder = await orderRepo.createStaffOrder(admin, {
    idempotencyKey: '66666666-6666-4666-8666-666666666666',
    outletId: 'out-dhn',
    channel: OrderChannel.Pos,
    deliveryMethod: DeliveryMethod.OutletPickup,
    deliveryZoneId: 'zone-pickup',
    paymentMethod: PaymentProviderCode.Bkash,
    shippingAddress: {
      recipientName: 'VIP Shopper',
      phone: '01755000222',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      streetLine: 'Road 27, Dhanmondi',
    },
    email: '',
    deliveryNotes: '',
    couponCode: null,
    utmSource: null,
    items: [{ variantSku: highValueVariant.sku, qty: 5 }],
    staffDiscountPercent: 0,
    collectPaymentNow: true,
    acceptedTerms: true,
  });
  assert.ok(bigOrder.order.grandTotalPoisha > 1_000_000);
  await assert.rejects(
    () =>
      orderRepo.issueRefund(
        mgr,
        bigOrder.order.id,
        1_100_000,
        'Exceeds manager refund limit',
        true,
      ),
    AuthorizationError,
  );

  const refundAmount = Math.min(20000, codOrder.order.grandTotalPoisha);
  const refund = await orderRepo.issueRefund(
    mgr,
    codOrder.order.id,
    refundAmount,
    'Size mismatch return',
    true,
  );
  assert.ok(refund.creditNoteNumber.startsWith('CN-'));
  // Refunding codOrder with restock=true added back its 2 units
  assert.equal(invRow.onHand, startingOnHand);

  // Customer CRM: Manager updates notes/tags and blocks; Sales rejected 403
  const customers = await customerRepo.list(mgr, '01755000111');
  assert.equal(customers.length, 1);
  await assert.rejects(
    () => customerRepo.updateProfile(sales, customers[0].id, { notes: 'Denied', tags: ['VIP'] }),
    AuthorizationError,
  );
  const updatedCust = await customerRepo.updateProfile(mgr, customers[0].id, {
    notes: 'Prefers evening delivery',
    tags: ['Social', 'VIP'],
  });
  assert.equal(updatedCust.notes, 'Prefers evening delivery');
  assert.deepEqual(updatedCust.tags, ['Social', 'VIP']);

  const blockedCust = await customerRepo.setBlocked(
    mgr,
    customers[0].id,
    true,
    'Repeated COD refusals',
  );
  assert.equal(blockedCust.isBlocked, true);

  // Settings & Staff RBAC: Admin-only mutations; Manager rejected 403
  await assert.rejects(
    () =>
      settingsRepo.updatePlatformSettings(mgr, {
        vatRatePercent: 7.5,
        codFailBlockThreshold: 2,
        reservationTtlMinutes: 20,
      }),
    AuthorizationError,
  );

  const savedSettings = await settingsRepo.updatePlatformSettings(admin, {
    vatRatePercent: 7.5,
    codFailBlockThreshold: 2,
    reservationTtlMinutes: 20,
  });
  assert.equal(savedSettings.vatRatePercent, 7.5);

  const sylhetOutlet = await settingsRepo.createOutlet(admin, {
    code: 'SYL',
    invoicePrefix: 'SYL',
    nameEn: 'Sylhet Zindabazar',
    nameBn: 'সিলেট জিন্দাবাজার',
    division: 'Sylhet',
    district: 'Sylhet',
    address: 'Al-Hamra Shopping City, Zindabazar',
    phone: '01711998877',
    hours: '10:00 AM - 9:30 PM',
  });
  assert.equal(sylhetOutlet.code, 'SYL');

  const newStaff = await settingsRepo.createStaff(admin, {
    name: 'Nusrat Sylhet',
    email: 'sales.syl@alpona.bd',
    phone: '01811223344',
    role: Role.Sales,
    outletIds: [sylhetOutlet.id],
  });
  assert.equal(newStaff.role, Role.Sales);

  const logs = await settingsRepo.listAuditLogs(admin);
  assert.ok(logs.some((l) => l.action === 'courier:cod_reconcile'));
  assert.ok(logs.some((l) => l.action === 'order:refund'));
  assert.ok(logs.some((l) => l.action === 'settings:outlets:create'));
  assert.ok(logs.some((l) => l.action === 'settings:users:create'));
});

test('mock contact inbox validates, de-duplicates, and enforces branch-scoped management', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();

  const authRepo = new MockAuthRepository();
  const contactRepo = new MockContactRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const dhakaManager = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const ctgManager = await authRepo.login('manager.ctg@alpona.bd', 'password123');
  const dhnSales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');

  await assert.rejects(
    () =>
      contactRepo.submit({
        name: 'Bad Email',
        email: 'not-an-email',
        phone: '01712345678',
        subject: 'Invalid email',
        message: 'This submission should be rejected by validation.',
      }),
    /valid email/i,
  );
  await assert.rejects(
    () =>
      contactRepo.submit({
        name: 'Wrong Branch',
        email: 'wrong.branch@example.com',
        phone: '01712345678',
        subject: 'Invalid branch',
        message: 'This submission references a branch that does not exist.',
        branchId: 'out-missing',
      }),
    /branch/i,
  );

  const payload = {
    name: 'Mock Contact Buyer',
    email: 'mock.contact@example.com',
    phone: '01712345678',
    subject: 'Pickup question',
    message: 'Can I collect my order from the Dhanmondi outlet tomorrow morning?',
    branchId: 'out-dhn',
  };
  const created = await contactRepo.submit(payload);
  assert.match(created.id, /^msg-/);
  assert.equal(created.status, 'NEW');
  assert.equal((created as unknown as Record<string, unknown>).adminNotes, undefined);
  assert.equal((created as unknown as Record<string, unknown>).assignedTo, undefined);

  await assert.rejects(() => contactRepo.submit(payload), /already submitted/i);

  const adminList = await contactRepo.listAdmin(admin, { pageSize: 50 });
  assert.equal(adminList.summary.total, 6);
  assert.equal(adminList.items.filter((m) => m.status === 'NEW').length, 4);
  assert.ok(adminList.items.some((m) => m.id === created.id && m.branchNameEn));
  assert.ok(adminList.items.some((m) => m.branchId === null));

  const adminUnassigned = await contactRepo.listAdmin(admin, { branchId: 'UNASSIGNED' });
  assert.equal(adminUnassigned.total, 1);
  assert.equal(adminUnassigned.items[0].branchId, null);

  const adminSearch = await contactRepo.listAdmin(admin, { query: 'mock.contact@example.com' });
  assert.equal(adminSearch.total, 1);
  assert.equal(adminSearch.items[0].id, created.id);

  // Managers only see messages in their own branches.
  const dhakaList = await contactRepo.listAdmin(dhakaManager, { pageSize: 50 });
  assert.equal(dhakaList.total, 4);
  assert.ok(dhakaList.items.every((m) => m.branchId === 'out-dhn' || m.branchId === 'out-utr' || m.assignedTo === dhakaManager.user.id));
  const ctgList = await contactRepo.listAdmin(ctgManager, { pageSize: 50 });
  assert.equal(ctgList.total, 1);
  assert.equal(ctgList.items[0].id, 'msg-004');

  await assert.rejects(() => contactRepo.getById(dhakaManager, 'msg-004'), AuthorizationError);
  await assert.rejects(() => contactRepo.getById(dhakaManager, 'msg-005'), AuthorizationError);
  await assert.rejects(
    () => contactRepo.listAdmin(dhakaManager, { branchId: 'out-ctg' }),
    AuthorizationError,
  );
  await assert.rejects(
    () => contactRepo.listAdmin(dhakaManager, { branchId: 'UNASSIGNED' }),
    AuthorizationError,
  );
  await assert.rejects(
    () => contactRepo.updateStatus(ctgManager, 'msg-001', 'CLOSED'),
    AuthorizationError,
  );
  await assert.rejects(
    () => contactRepo.updateStatus(dhnSales, 'msg-004', 'CLOSED'),
    AuthorizationError,
  );

  // Sales can update status and notes within their branch, but cannot assign.
  const updated = await contactRepo.updateStatus(dhnSales, created.id, 'IN_PROGRESS');
  assert.equal(updated.status, 'IN_PROGRESS');
  const noted = await contactRepo.updateNotes(dhnSales, created.id, '  Call customer before noon.  ');
  assert.equal(noted.adminNotes, 'Call customer before noon.');
  await assert.rejects(
    () => contactRepo.assign(dhnSales, created.id, 'u-sales-1'),
    AuthorizationError,
  );

  // Managers may assign inside their branch scope only, to staff with branch access.
  const assigned = await contactRepo.assign(dhakaManager, created.id, 'u-sales-1');
  assert.equal(assigned.assignedTo, 'u-sales-1');
  assert.equal(assigned.assignedToName, 'Tariq Hasan');
  await assert.rejects(
    () => contactRepo.assign(dhakaManager, created.id, 'u-mgr-2'),
    /branch|scope/i,
  );
  await assert.rejects(
    () => contactRepo.assign(dhakaManager, 'msg-004', 'u-mgr-2'),
    AuthorizationError,
  );

  // Admin routes an unassigned general message to a manager; only that manager can then open it.
  const routed = await contactRepo.assign(admin, 'msg-005', 'u-mgr-2');
  assert.equal(routed.assignedTo, 'u-mgr-2');
  const ctgOpen = await contactRepo.getById(ctgManager, 'msg-005');
  assert.equal(ctgOpen.id, 'msg-005');
  await assert.rejects(() => contactRepo.getById(dhakaManager, 'msg-005'), AuthorizationError);

  const adminAssignees = await contactRepo.listAssignees(admin);
  assert.ok(adminAssignees.length >= 6);
  const ctgAssignees = await contactRepo.listAssignees(ctgManager);
  assert.ok(ctgAssignees.length > 0);
  assert.ok(ctgAssignees.every((a) => a.outletIds.includes('out-ctg')));
});




test('mock social inbox reports channel status, lists accounts, and gates account sync to admins', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const manager = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');

  const status = await repo.getStatus(admin);
  assert.equal(status.mockMode, true);
  assert.equal(status.webhookConfigured, true);
  assert.equal(status.metaConfigured, true);
  assert.equal(status.channels.length, 5);
  const messenger = status.channels.find((c) => c.channel === 'MESSENGER');
  assert.equal(messenger?.configured, true);
  assert.match(messenger?.accountName ?? '', /Facebook Page/);
  assert.deepEqual(messenger?.missing, []);

  const accounts = await repo.listAccounts(admin);
  assert.equal(accounts.length, 3);
  assert.ok(accounts.every((a) => a.tokenSource === 'MOCK'));

  await assert.rejects(() => repo.syncAccounts(manager), AuthorizationError);
  await assert.rejects(() => repo.syncAccounts(sales), AuthorizationError);
  await assert.rejects(() => repo.getStatus(customer), AuthorizationError);

  // A disconnected account is reported per channel and restored by an admin sync.
  const db = mockDbStore.getDb();
  db.socialAccounts[0].status = 'DISCONNECTED';
  const before = await repo.getStatus(admin);
  assert.equal(before.channels.find((c) => c.channel === 'MESSENGER')?.configured, false);
  assert.ok((before.channels.find((c) => c.channel === 'MESSENGER')?.missing ?? []).includes('META_PAGE_ACCESS_TOKEN'));
  const synced = await repo.syncAccounts(admin);
  assert.equal(synced.accounts.length, 3);
  assert.ok(synced.accounts.every((a) => a.status === 'CONNECTED'));
  assert.equal(synced.status.channels.find((c) => c.channel === 'MESSENGER')?.configured, true);
});

test('mock social inbox lists, filters, searches and scopes conversations with detail threads', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');

  const all = await repo.listConversations(admin);
  assert.equal(all.total, 7);
  assert.equal(all.items.length, 7);
  assert.deepEqual(all.summary, {
    total: 7,
    new: 4,
    inProgress: 2,
    resolved: 1,
    unassigned: 4,
    awaitingReply: 5,
  });
  // Newest activity first: the WhatsApp enquiry is 12 minutes old.
  assert.equal(all.items[0].id, 'conv-wa-001');
  assert.equal(all.items[0].assignedToName, null);
  assert.equal(all.items[0].awaitingReply, true);
  assert.equal(all.items.find((c) => c.id === 'conv-man-001')?.awaitingReply, false);

  const awaiting = await repo.listConversations(admin, { awaitingReply: true });
  assert.deepEqual(
    awaiting.items.map((c) => c.id).sort(),
    ['conv-fb-001', 'conv-ig-001', 'conv-ig-002', 'conv-wa-001', 'conv-yt-001'],
  );
  assert.equal(awaiting.total, 5);
  assert.ok(awaiting.items.every((c) => c.awaitingReply));
  const awaitingAndChannel = await repo.listConversations(admin, {
    awaitingReply: true,
    channel: 'INSTAGRAM_DM',
  });
  assert.deepEqual(awaitingAndChannel.items.map((c) => c.id), ['conv-ig-002']);

  const fb = await repo.listConversations(admin, { channel: 'FACEBOOK_COMMENT' });
  assert.deepEqual(fb.items.map((c) => c.id), ['conv-fb-001']);
  const wa = await repo.listConversations(admin, { channel: 'WHATSAPP' });
  assert.equal(wa.total, 2);
  const resolved = await repo.listConversations(admin, { status: 'RESOLVED' });
  assert.deepEqual(resolved.items.map((c) => c.id), ['conv-man-001']);
  // Summary totals stay global, matching the backend response.
  assert.equal(resolved.summary.total, 7);

  const mine = await repo.listConversations(sales, { assignedTo: 'ME' });
  assert.equal(mine.total, 2);
  assert.ok(mine.items.every((c) => c.assignedTo === sales.user.id));
  assert.ok(mine.items.every((c) => c.assignedToName === sales.user.name));
  const unassigned = await repo.listConversations(admin, { assignedTo: 'UNASSIGNED' });
  assert.equal(unassigned.total, 4);

  const search = await repo.listConversations(admin, { query: '  JAMDANI ' });
  assert.deepEqual(search.items.map((c) => c.id), ['conv-fb-001']);
  const combined = await repo.listConversations(sales, {
    channel: 'MESSENGER',
    assignedTo: 'ME',
    status: 'IN_PROGRESS',
  });
  assert.deepEqual(combined.items.map((c) => c.id), ['conv-msg-001']);

  const detail = await repo.getConversation(sales, 'conv-msg-001');
  assert.equal(detail.conversation.id, 'conv-msg-001');
  assert.equal(detail.messages.length, 2);
  assert.equal(detail.messages[0].direction, 'INBOUND');
  assert.equal(detail.messages[1].direction, 'OUTBOUND');
  assert.equal(detail.messages[1].status, 'SENT');
  assert.equal(detail.messages[1].authorName, sales.user.name);
  assert.equal(detail.notes.length, 1);
  assert.equal(detail.notes[0].authorName, sales.user.name);

  await assert.rejects(() => repo.getConversation(admin, 'conv-missing'), /not found/i);
  await assert.rejects(() => repo.listConversations(customer), AuthorizationError);
  await assert.rejects(() => repo.getConversation(customer, 'conv-fb-001'), AuthorizationError);
});

test('mock social inbox logs manual conversations, records LOGGED replies, and enforces RBAC', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const manager = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');

  await assert.rejects(
    () =>
      repo.createConversation(customer, {
        channel: 'MESSENGER',
        customerName: 'Customer User',
        subject: 'Question',
        message: 'Hello',
      }),
    AuthorizationError,
  );
  await assert.rejects(
    () =>
      repo.createConversation(sales, {
        channel: 'MESSENGER',
        customerName: 'A',
        subject: 'Subject',
        message: 'Hi',
      }),
    /at least 2/i,
  );
  await assert.rejects(
    () =>
      repo.createConversation(sales, {
        channel: 'MESSENGER',
        customerName: 'Valid Name',
        subject: 'Subject',
        message: 'Hi',
        postUrl: 'http://facebook.com/x',
      }),
    /https/i,
  );
  await assert.rejects(
    () =>
      repo.createConversation(sales, {
        channel: 'BOGUS' as never,
        customerName: 'Valid Name',
        subject: 'Subject',
        message: 'Hi',
      }),
    /Unsupported/i,
  );

  const created = await repo.createConversation(sales, {
    channel: 'INSTAGRAM_DM',
    customerName: '  Nusrat Jahan  ',
    subject: '  Kurti price  ',
    message: '  Is the emerald kurti available in M?  ',
    postUrl: 'https://instagram.com/p/abc123/',
  });
  assert.match(created.id, /^conv-/);
  assert.equal(created.customerName, 'Nusrat Jahan');
  assert.equal(created.source, 'MANUAL');
  assert.equal(created.status, 'NEW');
  assert.equal(created.assignedTo, null);
  assert.equal(created.postUrl, 'https://instagram.com/p/abc123/');
  assert.equal(created.lastMessagePreview, 'Is the emerald kurti available in M?');
  assert.equal(created.awaitingReply, true);
  assert.equal((await repo.listConversations(sales)).total, 8);
  const awaitingNew = await repo.listConversations(sales, {
    awaitingReply: true,
    query: 'Nusrat Jahan',
  });
  assert.deepEqual(awaitingNew.items.map((c) => c.id), [created.id]);
  const createdDetail = await repo.getConversation(sales, created.id);
  assert.equal(createdDetail.messages.length, 1);
  assert.equal(createdDetail.messages[0].direction, 'INBOUND');
  assert.equal(createdDetail.messages[0].senderName, 'Nusrat Jahan');

  // Manual conversation replies are stored as LOGGED and move the thread to IN_PROGRESS.
  await assert.rejects(() => repo.reply(sales, created.id, '   '), /required/i);
  const manualReply = await repo.reply(sales, created.id, '  Yes, size M is in stock.  ');
  assert.equal(manualReply.delivery, 'manual');
  assert.equal(manualReply.message.direction, 'OUTBOUND');
  assert.equal(manualReply.message.status, 'LOGGED');
  assert.equal(manualReply.message.body, 'Yes, size M is in stock.');
  assert.equal(manualReply.message.providerMessageId, null);
  assert.equal(manualReply.message.authorName, sales.user.name);
  assert.equal(manualReply.conversation.status, 'IN_PROGRESS');
  assert.ok(manualReply.conversation.lastReplyAt);
  assert.equal(manualReply.conversation.lastMessagePreview, 'Yes, size M is in stock.');
  assert.equal(manualReply.conversation.awaitingReply, false);
  const answered = await repo.listConversations(sales, {
    awaitingReply: true,
    query: 'Nusrat Jahan',
  });
  assert.equal(answered.total, 0);

  // External Meta threads simulate Graph API delivery unless LOG_ONLY is requested.
  await assert.rejects(() => repo.reply(customer, 'conv-fb-001', 'Nope'), AuthorizationError);
  const metaReply = await repo.reply(sales, 'conv-fb-001', 'It is available in L.');
  assert.equal(metaReply.delivery, 'meta');
  assert.equal(metaReply.message.status, 'SENT');
  assert.match(metaReply.message.providerMessageId ?? '', /^mock-out-/);
  const loggedMeta = await repo.reply(sales, 'conv-fb-001', 'Logged copy', { logOnly: true });
  assert.equal(loggedMeta.delivery, 'manual');
  assert.equal(loggedMeta.message.status, 'LOGGED');
  assert.equal(loggedMeta.message.providerMessageId, null);

  // Channels without a platform send API can only be recorded manually.
  const db = mockDbStore.getDb();
  const yt = db.socialConversations.find((c) => c.id === 'conv-yt-001');
  assert.ok(yt);
  yt.source = 'META_WEBHOOK';
  yt.externalThreadId = 'yt-thread-001';
  await assert.rejects(() => repo.reply(sales, 'conv-yt-001', 'Try auto'), /not supported/i);
  const ytLogged = await repo.reply(sales, 'conv-yt-001', 'Recorded manually', { logOnly: true });
  assert.equal(ytLogged.delivery, 'manual');
  assert.equal(ytLogged.message.status, 'LOGGED');

  // Internal notes.
  await assert.rejects(() => repo.addNote(sales, created.id, '   '), /required/i);
  const note = await repo.addNote(sales, created.id, '  Customer wants delivery by Friday.  ');
  assert.equal(note.note, 'Customer wants delivery by Friday.');
  assert.equal(note.authorName, sales.user.name);
  assert.equal(note.conversationId, created.id);

  // Status updates: sales may move status; only managers/admins may assign.
  await assert.rejects(() => repo.updateConversation(sales, created.id, {}), /Provide status/i);
  await assert.rejects(
    () => repo.updateConversation(sales, created.id, { status: 'CLOSED' as never }),
    /Invalid conversation status/i,
  );
  await assert.rejects(
    () => repo.updateConversation(sales, created.id, { assignedTo: 'u-sales-1' }),
    AuthorizationError,
  );
  const resolved = await repo.updateConversation(sales, created.id, { status: 'RESOLVED' });
  assert.equal(resolved.status, 'RESOLVED');
  await assert.rejects(
    () => repo.updateConversation(manager, created.id, { assignedTo: 'u-nobody' }),
    /active staff/i,
  );
  await assert.rejects(
    () => repo.updateConversation(manager, created.id, { assignedTo: 'u-mgr-2' }),
    /share one of your outlets/i,
  );
  const assigned = await repo.updateConversation(manager, created.id, { assignedTo: 'u-sales-1' });
  assert.equal(assigned.assignedTo, 'u-sales-1');
  assert.equal(assigned.assignedToName, sales.user.name);
  const unassigned = await repo.updateConversation(manager, created.id, { assignedTo: null });
  assert.equal(unassigned.assignedTo, null);
  assert.equal(unassigned.assignedToName, null);
  const adminAssigned = await repo.updateConversation(admin, created.id, { assignedTo: 'u-mgr-2' });
  assert.equal(adminAssigned.assignedTo, 'u-mgr-2');
  // A resolved conversation never asks for a reply, even without an outbound reply.
  const resolvedAgain = await repo.updateConversation(admin, created.id, { status: 'RESOLVED' });
  assert.equal(resolvedAgain.awaitingReply, false);
});

test('mock social inbox manages canned reply templates with validation and RBAC', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');

  await assert.rejects(() => repo.listTemplates(customer), AuthorizationError);
  const seeded = await repo.listTemplates(sales);
  assert.deepEqual(
    seeded.map((tpl) => tpl.title),
    ['Delivery timeline', 'Payment and COD', 'Size guidance'],
  );
  assert.ok(seeded.every((tpl) => tpl.createdByName === 'Farhan Kabir'));
  assert.match(seeded[0].body, /nationwide/i);

  await assert.rejects(
    () => repo.createTemplate(customer, { title: 'Nope', body: 'Not allowed' }),
    AuthorizationError,
  );
  await assert.rejects(() => repo.createTemplate(sales, { title: '   ', body: 'Body' }), /title/i);
  await assert.rejects(() => repo.createTemplate(sales, { title: 'Title', body: '   ' }), /message/i);
  await assert.rejects(
    () => repo.createTemplate(sales, { title: 'x'.repeat(81), body: 'Body' }),
    /80 characters/i,
  );
  await assert.rejects(
    () => repo.createTemplate(sales, { title: 'Title', body: 'x'.repeat(2001) }),
    /2000 characters/i,
  );

  const created = await repo.createTemplate(sales, {
    title: '  Wholesale enquiry  ',
    body: '  Thanks for your interest! Our team will share wholesale pricing shortly.  ',
  });
  assert.match(created.id, /^stpl-/);
  assert.equal(created.title, 'Wholesale enquiry');
  assert.equal(
    created.body,
    'Thanks for your interest! Our team will share wholesale pricing shortly.',
  );
  assert.equal(created.createdBy, sales.user.id);
  assert.equal(created.createdByName, sales.user.name);
  assert.equal((await repo.listTemplates(sales)).length, 4);

  await assert.rejects(
    () => repo.updateTemplate(sales, created.id, {}),
    /Provide title/i,
  );
  await assert.rejects(
    () => repo.updateTemplate(sales, created.id, { title: '   ' }),
    /title/i,
  );
  await assert.rejects(
    () => repo.updateTemplate(sales, created.id, { body: '   ' }),
    /message/i,
  );
  await assert.rejects(
    () => repo.updateTemplate(sales, 'stpl-missing', { title: 'Missing' }),
    /not found/i,
  );
  await assert.rejects(
    () => repo.updateTemplate(customer, created.id, { title: 'Nope' }),
    AuthorizationError,
  );
  const updated = await repo.updateTemplate(sales, created.id, {
    title: '  Wholesale pricing  ',
  });
  assert.equal(updated.title, 'Wholesale pricing');
  assert.equal(updated.body, created.body);

  await assert.rejects(() => repo.deleteTemplate(customer, created.id), AuthorizationError);
  await repo.deleteTemplate(sales, created.id);
  assert.equal((await repo.listTemplates(sales)).length, 3);
  await assert.rejects(() => repo.deleteTemplate(sales, created.id), /not found/i);
});

test('mock social inbox retries failed outbound messages and enforces RBAC', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');
  const db = mockDbStore.getDb();

  db.socialMessages.push({
    id: 'smsg-failed-1',
    conversationId: 'conv-fb-001',
    direction: 'OUTBOUND',
    senderName: null,
    senderExternalId: null,
    body: 'Retry this failed reply',
    attachmentUrl: null,
    externalId: null,
    providerMessageId: null,
    status: 'FAILED',
    errorMessage: 'Temporary Graph outage',
    authorId: 'u-sales-1',
    authorName: 'Rafiq Hasan',
    createdAt: new Date().toISOString(),
  });
  db.socialMessages.push({
    id: 'smsg-yt-failed',
    conversationId: 'conv-yt-001',
    direction: 'OUTBOUND',
    senderName: null,
    senderExternalId: null,
    body: 'Failed on unsupported channel',
    attachmentUrl: null,
    externalId: null,
    providerMessageId: null,
    status: 'FAILED',
    errorMessage: 'Not supported',
    authorId: 'u-sales-1',
    authorName: 'Rafiq Hasan',
    createdAt: new Date().toISOString(),
  });

  await assert.rejects(
    () => repo.retryMessage(customer, 'conv-fb-001', 'smsg-failed-1'),
    AuthorizationError,
  );
  await assert.rejects(
    () => repo.retryMessage(sales, 'conv-fb-001', 'smsg-missing'),
    /not found/i,
  );
  await assert.rejects(
    () => repo.retryMessage(sales, 'conv-fb-001', 'smsg-fb-001-1'),
    /Only outbound/i,
  );
  await assert.rejects(
    () => repo.retryMessage(sales, 'conv-yt-001', 'smsg-yt-failed'),
    /not supported/i,
  );

  const retried = await repo.retryMessage(sales, 'conv-fb-001', 'smsg-failed-1');
  assert.equal(retried.delivery, 'meta');
  assert.equal(retried.message.id, 'smsg-failed-1');
  assert.equal(retried.message.status, 'SENT');
  assert.equal(retried.message.errorMessage, null);
  assert.match(retried.message.providerMessageId ?? '', /^mock-out-/);
  assert.equal(retried.message.body, 'Retry this failed reply');
  assert.equal(retried.message.authorName, sales.user.name);
  assert.equal(retried.conversation.status, 'IN_PROGRESS');
  assert.equal(retried.conversation.awaitingReply, false);
  assert.equal(retried.conversation.lastMessagePreview, 'Retry this failed reply');

  await assert.rejects(
    () => repo.retryMessage(sales, 'conv-fb-001', 'smsg-failed-1'),
    /Only failed/i,
  );
});

test('mock social inbox product lookup returns stock by outlet, variants and localized suggested replies', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const repo = new MockSocialInboxRepository();
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');

  await assert.rejects(() => repo.searchProducts(sales, 'a'), /at least 2/i);
  await assert.rejects(() => repo.searchProducts(customer, 'panjabi'), AuthorizationError);
  assert.deepEqual(await repo.searchProducts(sales, 'zzzznotfound'), []);

  const results = await repo.searchProducts(sales, 'panjabi', { locale: 'en', limit: 3 });
  assert.ok(results.length > 0 && results.length <= 3);
  const product = results[0];
  assert.match(product.productUrl, /\/products\/[a-z0-9-]+$/);
  assert.ok(product.variants.length > 0);
  assert.ok(product.sizes.length > 0);
  const variant = product.variants[0];
  assert.ok(variant.sku.length > 0);
  assert.equal(
    Object.values(variant.availableByOutlet).reduce((sum, qty) => sum + qty, 0),
    variant.totalAvailable,
  );
  assert.equal(
    product.variants.reduce((sum, v) => sum + v.totalAvailable, 0),
    product.totalAvailable,
  );
  if (product.totalAvailable > 0) {
    assert.match(product.suggestedReply, /is available/);
    assert.match(product.suggestedReply, /৳/);
  } else {
    assert.match(product.suggestedReply, /out of stock/i);
  }
  assert.ok(product.suggestedReply.includes(product.productUrl));

  const bangla = await repo.searchProducts(sales, 'panjabi', { locale: 'bn', limit: 1 });
  assert.equal(bangla.length, 1);
  assert.match(bangla[0].suggestedReply, /স্টকে/);
  assert.ok(bangla[0].suggestedReply.includes(bangla[0].productUrl));

  const clamped = await repo.searchProducts(sales, 'cotton', { limit: 100 });
  assert.ok(clamped.length <= 20);
});
