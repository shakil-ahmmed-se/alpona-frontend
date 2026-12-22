import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../../mocks/seed';
import { Role } from '../../shared/types/domain';
import { computeBackOfficeMetrics } from './backofficeAnalytics';

test('computeBackOfficeMetrics scopes Sales own metrics and builds 14-day trend and channel mix', () => {
  const db = createSeedDatabase('2026-12-14T10:00:00.000Z');
  const salesUser = db.users.find((u) => u.role === Role.Sales && u.outletIds.includes('out-dhn'))!;
  const dhnOrders = db.orders.filter((o) => o.outletId === 'out-dhn');
  const dhnInv = db.inventory.filter((i) => i.outletId === 'out-dhn');
  const dhnTransfers = db.stockTransfers.filter(
    (t) => t.fromOutletId === 'out-dhn' || t.toOutletId === 'out-dhn',
  );

  const metrics = computeBackOfficeMetrics({
    orders: dhnOrders,
    inventory: dhnInv,
    transfers: dhnTransfers,
    user: salesUser,
    referenceDateIso: '2026-12-14T10:00:00.000Z',
  });

  assert.equal(metrics.scopedOrderCount, dhnOrders.length);
  assert.ok(metrics.ownOrderCount > 0 && metrics.ownOrderCount < dhnOrders.length);
  assert.ok(metrics.ownRevenuePoisha > 0);
  assert.ok(metrics.paidRevenuePoisha >= metrics.ownRevenuePoisha);
  assert.equal(metrics.dailyRevenue.length, 14);
  assert.equal(metrics.channelMix.length, 6);
  assert.ok(metrics.topProducts.length === 5);
  assert.ok(metrics.lowStockCount > 0);
});
