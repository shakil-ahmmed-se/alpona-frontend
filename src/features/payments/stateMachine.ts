/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentAttemptStatus,
  type InventoryItem,
  type PaymentProviderCode,
  type Poisha,
  type StockMovement,
} from '../../shared/types/domain';

export interface InitiatePaymentInput {
  orderId: string;
  attemptId: string;
  amountPoisha: Poisha;
  customerPhone: string;
  callbackBaseUrl: string;
}

export interface InitiatePaymentResult {
  attemptId: string;
  gatewayPaymentId: string;
  redirectUrl: string;
  status: PaymentAttemptStatus;
}

export type SimulatedGatewayOutcome =
  | 'success'
  | 'insufficient_balance'
  | 'wrong_pin'
  | 'timeout'
  | 'user_cancelled'
  | 'network_error';

export interface VerifyPaymentInput {
  orderId: string;
  attemptId: string;
  gatewayPaymentId: string;
  expectedAmountPoisha: Poisha;
  simulatedOutcome?: SimulatedGatewayOutcome;
}

export interface VerifyPaymentResult {
  attemptStatus: PaymentAttemptStatus;
  verifiedAmountPoisha: Poisha;
  trxId: string | null;
  failureReason: string | null;
}

export interface RefundPaymentInput {
  orderId: string;
  trxId: string;
  amountPoisha: Poisha;
  reason: string;
}

export interface RefundPaymentResult {
  refundRef: string;
  status: 'REFUNDED' | 'FAILED';
}

export interface PaymentProvider {
  readonly code: PaymentProviderCode;
  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  verify(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  refund(input: RefundPaymentInput): Promise<RefundPaymentResult>;
}

export const ORDER_PAYMENT_TRANSITIONS: Record<
  OrderPaymentStatus,
  ReadonlyArray<OrderPaymentStatus>
> = {
  [OrderPaymentStatus.PendingPayment]: [
    OrderPaymentStatus.Paid,
    OrderPaymentStatus.PaymentFailed,
    OrderPaymentStatus.Cancelled,
    OrderPaymentStatus.Expired,
  ],
  [OrderPaymentStatus.PaymentFailed]: [
    OrderPaymentStatus.PendingPayment,
    OrderPaymentStatus.CodPending,
    OrderPaymentStatus.Cancelled,
    OrderPaymentStatus.Expired,
  ],
  [OrderPaymentStatus.CodPending]: [
    OrderPaymentStatus.Paid,
    OrderPaymentStatus.Cancelled,
  ],
  [OrderPaymentStatus.Paid]: [OrderPaymentStatus.Refunded],
  [OrderPaymentStatus.Cancelled]: [],
  [OrderPaymentStatus.Expired]: [OrderPaymentStatus.PendingPayment],
  [OrderPaymentStatus.Refunded]: [],
};

export const PAYMENT_ATTEMPT_TRANSITIONS: Record<
  PaymentAttemptStatus,
  ReadonlyArray<PaymentAttemptStatus>
> = {
  [PaymentAttemptStatus.Initiated]: [
    PaymentAttemptStatus.Pending,
    PaymentAttemptStatus.Cancelled,
  ],
  [PaymentAttemptStatus.Pending]: [
    PaymentAttemptStatus.Success,
    PaymentAttemptStatus.Failed,
    PaymentAttemptStatus.Cancelled,
    PaymentAttemptStatus.Timeout,
  ],
  [PaymentAttemptStatus.Success]: [],
  [PaymentAttemptStatus.Failed]: [],
  [PaymentAttemptStatus.Cancelled]: [],
  [PaymentAttemptStatus.Timeout]: [PaymentAttemptStatus.Success, PaymentAttemptStatus.Failed],
};

export const ORDER_FULFILLMENT_TRANSITIONS: Record<
  OrderFulfillmentStatus,
  ReadonlyArray<OrderFulfillmentStatus>
> = {
  [OrderFulfillmentStatus.Pending]: [
    OrderFulfillmentStatus.Confirmed,
    OrderFulfillmentStatus.Cancelled,
  ],
  [OrderFulfillmentStatus.Confirmed]: [
    OrderFulfillmentStatus.Packed,
    OrderFulfillmentStatus.Cancelled,
  ],
  [OrderFulfillmentStatus.Packed]: [
    OrderFulfillmentStatus.Shipped,
    OrderFulfillmentStatus.Cancelled,
  ],
  [OrderFulfillmentStatus.Shipped]: [
    OrderFulfillmentStatus.Delivered,
    OrderFulfillmentStatus.Returned,
  ],
  [OrderFulfillmentStatus.Delivered]: [
    OrderFulfillmentStatus.Returned,
    OrderFulfillmentStatus.Refunded,
  ],
  [OrderFulfillmentStatus.Returned]: [OrderFulfillmentStatus.Refunded],
  [OrderFulfillmentStatus.Cancelled]: [],
  [OrderFulfillmentStatus.Refunded]: [],
};

export function assertValidOrderPaymentTransition(
  from: OrderPaymentStatus,
  to: OrderPaymentStatus,
): void {
  if (from === to) return;
  if (!ORDER_PAYMENT_TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid order payment status transition: ${from} -> ${to}`);
  }
}

export function assertValidPaymentAttemptTransition(
  from: PaymentAttemptStatus,
  to: PaymentAttemptStatus,
): void {
  if (!PAYMENT_ATTEMPT_TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid payment attempt transition: ${from} -> ${to}`);
  }
}

export function assertValidFulfillmentTransition(
  from: OrderFulfillmentStatus,
  to: OrderFulfillmentStatus,
): void {
  if (!ORDER_FULFILLMENT_TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid fulfillment status transition: ${from} -> ${to}`);
  }
}

export interface StockLineRequest {
  variantId: string;
  qty: number;
}

export interface ReservationResult {
  ok: boolean;
  error?: string;
}

/**
 * Pure, atomic, and idempotent stock reservation & deduction engine.
 * Designed so concurrent checkouts for the last item in an outlet allow only one winner,
 * and duplicate payment verifications never double-deduct stock.
 */
export class InventoryReservationEngine {
  private inventoryMap = new Map<string, InventoryItem>();
  private reservedByOrder = new Map<string, { outletId: string; lines: StockLineRequest[] }>();
  private committedOrderIds = new Set<string>();
  private processedTrxIds = new Set<string>();
  private ledger: StockMovement[] = [];

  constructor(initialInventory: InventoryItem[]) {
    for (const item of initialInventory) {
      this.inventoryMap.set(this.key(item.variantId, item.outletId), { ...item });
    }
  }

  private key(variantId: string, outletId: string): string {
    return `${variantId}::${outletId}`;
  }

  getStock(variantId: string, outletId: string): InventoryItem | undefined {
    const row = this.inventoryMap.get(this.key(variantId, outletId));
    return row ? { ...row } : undefined;
  }

  getAvailable(variantId: string, outletId: string): number {
    const row = this.inventoryMap.get(this.key(variantId, outletId));
    if (!row) return 0;
    return Math.max(0, row.onHand - row.reserved);
  }

  getLedger(): ReadonlyArray<StockMovement> {
    return [...this.ledger];
  }

  reserve(orderId: string, outletId: string, lines: StockLineRequest[]): ReservationResult {
    if (this.committedOrderIds.has(orderId)) {
      return { ok: false, error: 'Order already committed' };
    }
    if (this.reservedByOrder.has(orderId)) {
      return { ok: true };
    }

    for (const line of lines) {
      if (line.qty <= 0) {
        return { ok: false, error: 'Quantity must be positive' };
      }
      const available = this.getAvailable(line.variantId, outletId);
      if (available < line.qty) {
        return {
          ok: false,
          error: `Insufficient stock for ${line.variantId} at ${outletId} (available ${available}, requested ${line.qty})`,
        };
      }
    }

    const now = new Date().toISOString();
    for (const line of lines) {
      const k = this.key(line.variantId, outletId);
      const row = this.inventoryMap.get(k);
      if (row) {
        row.reserved += line.qty;
        row.updatedAt = now;
      }
    }

    this.reservedByOrder.set(orderId, {
      outletId,
      lines: lines.map((l) => ({ ...l })),
    });
    return { ok: true };
  }

  /**
   * Idempotently converts an active reservation into a permanent onHand deduction
   * and writes immutable stock_movements ledger entries.
   */
  commitDeduction(orderId: string, trxId: string, actorId: string | null = null): boolean {
    if (this.committedOrderIds.has(orderId) || this.processedTrxIds.has(trxId)) {
      return false;
    }

    const reservation = this.reservedByOrder.get(orderId);
    if (!reservation) {
      throw new Error(`No active stock reservation found for order ${orderId}`);
    }

    const now = new Date().toISOString();
    for (const line of reservation.lines) {
      const k = this.key(line.variantId, reservation.outletId);
      const row = this.inventoryMap.get(k);
      if (!row) {
        throw new Error(`Missing inventory row for ${k}`);
      }
      const before = row.onHand;
      row.reserved = Math.max(0, row.reserved - line.qty);
      row.onHand = Math.max(0, row.onHand - line.qty);
      row.updatedAt = now;

      this.ledger.push({
        id: `mov-${orderId}-${line.variantId}`,
        variantId: line.variantId,
        outletId: reservation.outletId,
        beforeOnHand: before,
        delta: -line.qty,
        afterOnHand: row.onHand,
        reason: 'sale',
        referenceType: 'order',
        referenceId: orderId,
        actorId,
        createdAt: now,
      });
    }

    this.reservedByOrder.delete(orderId);
    this.committedOrderIds.add(orderId);
    this.processedTrxIds.add(trxId);
    return true;
  }

  release(orderId: string): boolean {
    const reservation = this.reservedByOrder.get(orderId);
    if (!reservation) {
      return false;
    }
    const now = new Date().toISOString();
    for (const line of reservation.lines) {
      const row = this.inventoryMap.get(this.key(line.variantId, reservation.outletId));
      if (row) {
        row.reserved = Math.max(0, row.reserved - line.qty);
        row.updatedAt = now;
      }
    }
    this.reservedByOrder.delete(orderId);
    return true;
  }

  restock(
    orderId: string,
    outletId: string,
    lines: StockLineRequest[],
    reason: 'return' | 'cancel_restock',
    actorId: string | null = null,
  ): void {
    const now = new Date().toISOString();
    for (const line of lines) {
      const k = this.key(line.variantId, outletId);
      const row = this.inventoryMap.get(k);
      if (!row) continue;
      const before = row.onHand;
      row.onHand += line.qty;
      row.updatedAt = now;

      this.ledger.push({
        id: `mov-restock-${orderId}-${line.variantId}-${this.ledger.length}`,
        variantId: line.variantId,
        outletId,
        beforeOnHand: before,
        delta: line.qty,
        afterOnHand: row.onHand,
        reason,
        referenceType: 'order',
        referenceId: orderId,
        actorId,
        createdAt: now,
      });
    }
  }
}
