import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthorizationError,
  assertCan,
  assertDiscountWithinLimit,
  assertRefundWithinLimit,
  can,
  scopeByOutlets,
} from './permissions';
import { Role, type User } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';

const salesUser: User = {
  id: 'u-sales-1',
  email: 'sales@alpona.bd',
  phone: '01711000001',
  name: 'Tariq Hasan',
  role: Role.Sales,
  outletIds: ['out-dhn'],
  isActive: true,
  createdAt: '2026-12-01T00:00:00Z',
};

const managerUser: User = {
  id: 'u-mgr-1',
  email: 'mgr@alpona.bd',
  phone: '01711000002',
  name: 'Nusrat Jahan',
  role: Role.Manager,
  outletIds: ['out-dhn', 'out-utr'],
  isActive: true,
  createdAt: '2026-12-01T00:00:00Z',
};

const adminUser: User = {
  id: 'u-admin-1',
  email: 'admin@alpona.bd',
  phone: '01711000003',
  name: 'Farhan Kabir',
  role: Role.Admin,
  outletIds: ['out-dhn', 'out-utr', 'out-ctg'],
  isActive: true,
  createdAt: '2026-12-01T00:00:00Z',
};

test('declarative permissions enforce role capabilities and outlet scope', () => {
  assert.equal(can(salesUser, 'order:create:social', { outletId: 'out-dhn' }), true);
  assert.equal(can(salesUser, 'order:create:social', { outletId: 'out-ctg' }), false);
  assert.equal(can(salesUser, 'inventory:adjust', { outletId: 'out-dhn' }), false);
  assert.equal(can(managerUser, 'inventory:adjust', { outletId: 'out-utr' }), true);
  assert.equal(can(managerUser, 'inventory:adjust', { outletId: 'out-ctg' }), false);
  assert.equal(can(managerUser, 'settings:payments:manage'), false);
  assert.equal(can(adminUser, 'settings:payments:manage'), true);
});

test('assertCan throws AuthorizationError for unauthorized actions', () => {
  assert.throws(
    () => assertCan(salesUser, 'order:refund', { outletId: 'out-dhn' }),
    AuthorizationError,
  );
});

test('discount and refund ceilings match role rules', () => {
  assert.doesNotThrow(() => assertDiscountWithinLimit(Role.Sales, 10));
  assert.throws(() => assertDiscountWithinLimit(Role.Sales, 15), AuthorizationError);
  assert.doesNotThrow(() => assertRefundWithinLimit(Role.Manager, toPoisha(10000)));
  assert.throws(() => assertRefundWithinLimit(Role.Manager, toPoisha(10001)), AuthorizationError);
});

test('scopeByOutlets filters data and rejects cross-outlet queries', () => {
  const rows = [
    { id: '1', outletId: 'out-dhn' },
    { id: '2', outletId: 'out-utr' },
    { id: '3', outletId: 'out-ctg' },
  ];

  assert.equal(scopeByOutlets(salesUser, rows).length, 1);
  assert.equal(scopeByOutlets(managerUser, rows).length, 2);
  assert.equal(scopeByOutlets(adminUser, rows, 'ALL').length, 3);
  assert.throws(() => scopeByOutlets(salesUser, rows, 'out-ctg'), AuthorizationError);
});
