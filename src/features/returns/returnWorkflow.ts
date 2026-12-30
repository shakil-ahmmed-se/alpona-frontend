/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ReturnRequestStatus, ReturnRequestType } from '../../shared/types/domain';

/**
 * Mirrors the backend return/exchange transition map. Kept in sync with
 * e-commerce-backend/src/modules/marketing/returns/return-transition.util.ts.
 */
export const RETURN_TRANSITIONS: Record<ReturnRequestStatus, ReturnRequestStatus[]> = {
  REQUESTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['PICKUP_SCHEDULED', 'RECEIVED', 'REFUND_PENDING', 'EXCHANGE_PENDING', 'CANCELLED'],
  PICKUP_SCHEDULED: ['RECEIVED', 'CANCELLED'],
  RECEIVED: ['REFUND_PENDING', 'EXCHANGE_PENDING'],
  REFUND_PENDING: ['REFUNDED', 'CANCELLED'],
  REFUNDED: [],
  EXCHANGE_PENDING: ['EXCHANGED', 'CANCELLED'],
  EXCHANGED: [],
  REJECTED: [],
  CANCELLED: [],
};

const RETURN_ONLY_TARGETS: ReadonlySet<ReturnRequestStatus> = new Set([
  'REFUND_PENDING',
  'REFUNDED',
]);
const EXCHANGE_ONLY_TARGETS: ReadonlySet<ReturnRequestStatus> = new Set([
  'EXCHANGE_PENDING',
  'EXCHANGED',
]);

export const ACTIVE_RETURN_STATUSES: ReturnRequestStatus[] = [
  'REQUESTED',
  'UNDER_REVIEW',
  'APPROVED',
  'PICKUP_SCHEDULED',
  'RECEIVED',
  'REFUND_PENDING',
  'EXCHANGE_PENDING',
];

export function isReturnTransitionAllowed(
  type: ReturnRequestType,
  from: ReturnRequestStatus,
  to: ReturnRequestStatus,
): boolean {
  if (from === to) return true;
  if (type === 'EXCHANGE' && RETURN_ONLY_TARGETS.has(to)) return false;
  if (type === 'RETURN' && EXCHANGE_ONLY_TARGETS.has(to)) return false;
  return (RETURN_TRANSITIONS[from] ?? []).includes(to);
}

/** Forward transitions available to staff from the current status. */
export function allowedNextReturnStatuses(
  type: ReturnRequestType,
  from: ReturnRequestStatus,
): ReturnRequestStatus[] {
  return (RETURN_TRANSITIONS[from] ?? []).filter((to) =>
    isReturnTransitionAllowed(type, from, to),
  );
}

export function isTerminalReturnStatus(status: ReturnRequestStatus): boolean {
  return (RETURN_TRANSITIONS[status] ?? []).length === 0;
}
