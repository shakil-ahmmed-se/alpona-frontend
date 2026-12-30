/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthorizationError } from '../../../features/auth-rbac/permissions';
import {
  OrderFulfillmentStatus,
  OrderPaymentStatus,
} from '../../../shared/types/domain';
import { mockDbStore } from '../../mockDb';
import {
  MockAuthRepository,
  MockCustomerRepository,
  MockNewsletterRepository,
  MockOrderRepository,
  MockReturnRepository,
  MockReviewRepository,
} from './mockRepositories';

test('mock review repository supports public listing, duplicate guard, and moderation', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const reviews = new MockReviewRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const db = mockDbStore.getDb();
  const product = db.products[3];

  const publicBefore = await reviews.listApproved(product.id);
  assert.ok(publicBefore.every((r) => r.isApproved && r.productId === product.id));

  const created = await reviews.create(customer, {
    productId: product.id,
    rating: 4,
    comment: '  Lovely handloom finish and quick delivery.  ',
  });
  assert.equal(created.isApproved, true);
  assert.equal(created.comment, 'Lovely handloom finish and quick delivery.');
  assert.ok(created.customerId);

  await assert.rejects(
    () =>
      reviews.create(customer, {
        productId: product.id,
        rating: 5,
        comment: 'Duplicate review attempt',
      }),
    /already reviewed/i,
  );

  const hidden = await reviews.setApproval(admin, created.id, false);
  assert.equal(hidden.isApproved, false);
  assert.ok(
    (await reviews.listAdmin(admin, { status: 'pending' })).some((r) => r.id === created.id),
  );
  assert.ok(!(await reviews.listApproved(product.id)).some((r) => r.id === created.id));

  const approved = await reviews.setApproval(admin, created.id, true);
  assert.equal(approved.isApproved, true);
  assert.ok((await reviews.listApproved(product.id)).some((r) => r.id === created.id));

  const replied = await reviews.reply(admin, created.id, '  Thank you for shopping with Alpona!  ');
  assert.equal(replied.sellerReply, 'Thank you for shopping with Alpona!');
  await assert.rejects(() => reviews.reply(admin, created.id, '   '), /empty/i);

  await assert.rejects(() => reviews.listAdmin(sales), AuthorizationError);
  await reviews.remove(admin, created.id);
  assert.ok(!(await reviews.listAdmin(admin)).some((r) => r.id === created.id));
});

test('mock return repository enforces ownership, eligibility, transitions, and outlet scope', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const returns = new MockReturnRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const customer = await authRepo.login('customer@alpona.bd', 'password123');
  const salesDhn = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const salesUtr = await authRepo.login('sales.utr1@alpona.bd', 'password123');
  const db = mockDbStore.getDb();
  const customerRow = db.customers.find((c) => c.userId === customer.user.id)!;
  const ownOrders = db.orders.filter((o) => o.customerId === customerRow.id);
  assert.ok(ownOrders.length >= 2);

  const returnOrder = ownOrders[0];
  returnOrder.fulfillmentStatus = OrderFulfillmentStatus.Delivered;
  returnOrder.outletId = 'out-dhn';

  const created = await returns.create(customer, {
    orderId: returnOrder.id,
    reason: 'Size is too small for me',
    requestType: 'RETURN',
  });
  assert.equal(created.status, 'REQUESTED');
  assert.equal(created.type, 'RETURN');
  assert.equal(created.orderNumber, returnOrder.orderNumber);

  await assert.rejects(
    () =>
      returns.create(customer, {
        orderId: returnOrder.id,
        reason: 'Second active request',
      }),
    /already exists/i,
  );

  await assert.rejects(
    () => returns.updateStatus(admin, created.id, 'REFUNDED'),
    /Cannot transition/i,
  );

  const approved = await returns.updateStatus(admin, created.id, 'APPROVED', 'Approved by admin');
  assert.equal(approved.status, 'APPROVED');
  const pending = await returns.updateStatus(admin, created.id, 'REFUND_PENDING');
  assert.equal(pending.status, 'REFUND_PENDING');
  const refunded = await returns.updateStatus(admin, created.id, 'REFUNDED');
  assert.equal(refunded.status, 'REFUNDED');
  assert.equal(refunded.adminNotes, 'Approved by admin');
  await assert.rejects(
    () => returns.updateStatus(admin, created.id, 'APPROVED'),
    /Cannot transition/i,
  );

  const exchangeOrder = ownOrders[1];
  exchangeOrder.fulfillmentStatus = OrderFulfillmentStatus.Delivered;
  exchangeOrder.outletId = 'out-utr';
  const exchange = await returns.create(customer, {
    orderId: exchangeOrder.id,
    reason: 'Would like a different colour',
    requestType: 'EXCHANGE',
  });
  assert.equal(exchange.type, 'EXCHANGE');
  await returns.updateStatus(admin, exchange.id, 'APPROVED');
  await assert.rejects(
    () => returns.updateStatus(admin, exchange.id, 'REFUND_PENDING'),
    /Cannot transition/i,
  );
  await returns.updateStatus(admin, exchange.id, 'EXCHANGE_PENDING');
  const exchanged = await returns.updateStatus(admin, exchange.id, 'EXCHANGED');
  assert.equal(exchanged.status, 'EXCHANGED');

  const customerList = await returns.list(customer);
  assert.ok(customerList.some((r) => r.id === created.id));
  assert.ok(customerList.some((r) => r.id === exchange.id));
  const dhnList = await returns.list(salesDhn);
  assert.ok(dhnList.some((r) => r.id === created.id));
  assert.ok(!dhnList.some((r) => r.id === exchange.id));
  const utrList = await returns.list(salesUtr);
  assert.ok(utrList.some((r) => r.id === exchange.id));
  assert.ok(!utrList.some((r) => r.id === created.id));
  const adminList = await returns.list(admin);
  assert.ok(adminList.some((r) => r.id === created.id));
  assert.ok(adminList.some((r) => r.id === exchange.id));
});

test('mock newsletter repository deduplicates sign-ups and restricts admin actions', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const newsletter = new MockNewsletterRepository();
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const manager = await authRepo.login('manager.dhaka@alpona.bd', 'password123');
  const sales = await authRepo.login('sales.dhn1@alpona.bd', 'password123');

  const sub = await newsletter.subscribe('  New.Buyer@Example.com ');
  assert.equal(sub.alreadySubscribed, false);
  assert.equal(sub.subscriber.email, 'new.buyer@example.com');

  const again = await newsletter.subscribe('new.buyer@example.com');
  assert.equal(again.alreadySubscribed, true);
  assert.equal(again.subscriber.id, sub.subscriber.id);

  await assert.rejects(() => newsletter.subscribe('bad-email'), /valid email/i);
  await assert.rejects(() => newsletter.listAdmin(sales), AuthorizationError);
  await assert.rejects(() => newsletter.removeAdmin(sales, sub.subscriber.id), AuthorizationError);

  const managerList = await newsletter.listAdmin(manager);
  assert.equal(managerList.filter((r) => r.email === 'new.buyer@example.com').length, 1);
  await newsletter.removeAdmin(admin, sub.subscriber.id);
  assert.ok(!(await newsletter.listAdmin(admin)).some((r) => r.id === sub.subscriber.id));
});

test('mock loyal ledger credits COD collection once and exposes balance via customer repo', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const customers = new MockCustomerRepository();
  const orders = new MockOrderRepository();
  const customer = await authRepo.login('customer@alpona.bd', 'password123');
  const salesDhn = await authRepo.login('sales.dhn1@alpona.bd', 'password123');
  const db = mockDbStore.getDb();
  const customerRow = db.customers.find((c) => c.userId === customer.user.id)!;

  const initial = await customers.getLoyalty(customer);
  const expected = db.loyaltyLedger
    .filter((e) => e.customerId === customerRow.id)
    .reduce((sum, e) => sum + e.points, 0);
  assert.equal(initial.points, expected);

  const target = db.orders.find(
    (o) => o.customerId === customerRow.id && o.grandTotalPoisha >= 10_000,
  )!;
  assert.ok(target);
  target.outletId = 'out-dhn';
  target.paymentStatus = OrderPaymentStatus.CodPending;
  db.loyaltyLedger = db.loyaltyLedger.filter((e) => e.orderId !== target.id);
  const before = (await customers.getLoyalty(customer)).points;

  const paid = await orders.collectCodPayment(salesDhn, target.id);
  assert.equal(paid.paymentStatus, OrderPaymentStatus.Paid);
  const expectedAward = Math.floor(target.grandTotalPoisha / 10_000);
  const after = await customers.getLoyalty(customer);
  assert.equal(after.points, before + expectedAward);
  assert.ok(
    after.entries.some((e) => e.orderId === target.id && e.reason === 'ORDER_PAID'),
  );

  const again = await orders.collectCodPayment(salesDhn, target.id);
  assert.equal(again.paymentStatus, OrderPaymentStatus.Paid);
  assert.equal((await customers.getLoyalty(customer)).points, before + expectedAward);
});

test('mock order refund reverses previously awarded loyalty points once', async () => {
  mockDbStore.setSkipLatency(true);
  mockDbStore.reset();
  const authRepo = new MockAuthRepository();
  const customers = new MockCustomerRepository();
  const orders = new MockOrderRepository();
  const customer = await authRepo.login('customer@alpona.bd', 'password123');
  const admin = await authRepo.login('admin@alpona.bd', 'password123');
  const db = mockDbStore.getDb();
  const customerRow = db.customers.find((c) => c.userId === customer.user.id)!;

  const target = db.orders.find(
    (o) => o.customerId === customerRow.id && o.grandTotalPoisha >= 10_000,
  )!;
  assert.ok(target);
  db.loyaltyLedger = db.loyaltyLedger.filter((e) => e.orderId !== target.id);
  target.paymentStatus = OrderPaymentStatus.Paid;
  target.fulfillmentStatus = OrderFulfillmentStatus.Delivered;
  const award = Math.floor(target.grandTotalPoisha / 10_000);
  db.loyaltyLedger.push({
    id: 'loy-test-award',
    customerId: customerRow.id,
    points: award,
    reason: 'ORDER_PAID',
    orderId: target.id,
    createdAt: new Date().toISOString(),
  });
  const before = (await customers.getLoyalty(customer)).points;

  await orders.issueRefund(
    admin,
    target.id,
    target.grandTotalPoisha,
    'Full refund test',
    true,
  );
  const after = await customers.getLoyalty(customer);
  assert.equal(after.points, before - award);
  assert.ok(after.entries.some((e) => e.orderId === target.id && e.reason === 'ORDER_REFUNDED'));
});
