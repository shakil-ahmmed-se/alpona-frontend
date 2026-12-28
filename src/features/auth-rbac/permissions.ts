/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Role, type Poisha, type User } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';

export const PERMISSIONS = [
  'catalog:read',
  'catalog:create',
  'catalog:update',
  'catalog:delete',
  'order:create:web',
  'order:create:social',
  'order:read:own',
  'order:read:outlet',
  'order:read:all',
  'order:update:status',
  'order:cancel:pre_ship',
  'order:cancel:post_ship',
  'order:discount:apply',
  'order:refund',
  'payment:collect_cod',
  'invoice:read',
  'inventory:read:outlet',
  'inventory:read:all',
  'inventory:adjust',
  'inventory:transfer:request',
  'inventory:transfer:approve',
  'customer:read',
  'customer:update',
  'customer:block',
  'report:view:sales_own',
  'report:view:outlet',
  'report:view:global',
  'courier:book',
  'settings:outlets:manage',
  'settings:users:manage',
  'settings:payments:manage',
  'audit:read',
  // Marketing module extensions (kept in sync with backend auth.types.ts).
  'coupons:write',
  'reviews:moderate',
  // Customer contact inbox (branch-scoped on the backend).
  'contact:read',
  'contact:update',
  'contact:assign',
  // Social Inbox connected-account management (admin only; replies use contact:*).
  'social:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, ReadonlyArray<Permission>> = {
  [Role.Customer]: [
    'catalog:read',
    'order:create:web',
    'order:read:own',
    'order:cancel:pre_ship',
    'invoice:read',
  ],
  [Role.Sales]: [
    'catalog:read',
    'order:create:web',
    'order:create:social',
    'order:read:own',
    'order:read:outlet',
    'order:update:status',
    'order:cancel:pre_ship',
    'order:discount:apply',
    'payment:collect_cod',
    'invoice:read',
    'inventory:read:outlet',
    'customer:read',
    'report:view:sales_own',
    'courier:book',
    'contact:read',
    'contact:update',
  ],
  [Role.Manager]: [
    'catalog:read',
    'catalog:update',
    'order:create:web',
    'order:create:social',
    'order:read:own',
    'order:read:outlet',
    'order:update:status',
    'order:cancel:pre_ship',
    'order:cancel:post_ship',
    'order:discount:apply',
    'order:refund',
    'payment:collect_cod',
    'invoice:read',
    'inventory:read:outlet',
    'inventory:read:all',
    'inventory:adjust',
    'inventory:transfer:request',
    'inventory:transfer:approve',
    'customer:read',
    'customer:update',
    'customer:block',
    'report:view:sales_own',
    'report:view:outlet',
    'courier:book',
    'coupons:write',
    'reviews:moderate',
    'contact:read',
    'contact:update',
    'contact:assign',
  ],
  [Role.Admin]: [...PERMISSIONS],
};

export interface RoleLimits {
  maxDiscountPercent: number;
  maxRefundPoisha: Poisha | null;
}

export const ROLE_LIMITS: Record<Role, RoleLimits> = {
  [Role.Customer]: { maxDiscountPercent: 0, maxRefundPoisha: 0 },
  [Role.Sales]: { maxDiscountPercent: 10, maxRefundPoisha: 0 },
  [Role.Manager]: { maxDiscountPercent: 25, maxRefundPoisha: toPoisha(10000) },
  [Role.Admin]: { maxDiscountPercent: 100, maxRefundPoisha: null },
};

export class AuthorizationError extends Error {
  readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export interface PermissionContext {
  outletId?: string;
}

export function hasOutletAccess(user: Pick<User, 'role' | 'outletIds'>, outletId?: string): boolean {
  if (user.role === Role.Admin) {
    return true;
  }
  if (!outletId) {
    return user.outletIds.length > 0;
  }
  return user.outletIds.includes(outletId);
}

export function can(
  user: Pick<User, 'role' | 'outletIds' | 'isActive'> | null | undefined,
  permission: Permission,
  context?: PermissionContext,
): boolean {
  if (!user || !user.isActive) {
    return false;
  }
  const granted = ROLE_PERMISSIONS[user.role];
  if (!granted) return false;
  if (!granted.includes(permission)) {
    return false;
  }
  if (context?.outletId && permission !== 'inventory:read:all' && permission !== 'catalog:read') {
    return hasOutletAccess(user, context.outletId);
  }
  return true;
}

export function assertCan(
  user: Pick<User, 'role' | 'outletIds' | 'isActive'> | null | undefined,
  permission: Permission,
  context?: PermissionContext,
): void {
  if (!can(user, permission, context)) {
    throw new AuthorizationError(`Forbidden: missing permission "${permission}"`);
  }
}

export function assertDiscountWithinLimit(role: Role, discountPercent: number): void {
  const limit = ROLE_LIMITS[role].maxDiscountPercent;
  if (discountPercent > limit) {
    throw new AuthorizationError(
      `Discount ${discountPercent}% exceeds role "${role}" ceiling of ${limit}%`,
    );
  }
}

export function assertRefundWithinLimit(role: Role, refundPoisha: Poisha): void {
  const limit = ROLE_LIMITS[role].maxRefundPoisha;
  if (limit !== null && refundPoisha > limit) {
    throw new AuthorizationError(
      `Refund exceeds role "${role}" ceiling`,
    );
  }
}

export function scopeByOutlets<T extends { outletId: string }>(
  user: Pick<User, 'role' | 'outletIds'>,
  records: ReadonlyArray<T>,
  requestedOutletId?: string,
): T[] {
  if (user.role === Role.Admin) {
    if (!requestedOutletId || requestedOutletId === 'ALL') {
      return [...records];
    }
    return records.filter((row) => row.outletId === requestedOutletId);
  }

  if (requestedOutletId && requestedOutletId !== 'ALL') {
    if (!user.outletIds.includes(requestedOutletId)) {
      throw new AuthorizationError(`Forbidden: outlet "${requestedOutletId}" is outside user scope`);
    }
    return records.filter((row) => row.outletId === requestedOutletId);
  }

  return records.filter((row) => user.outletIds.includes(row.outletId));
}
