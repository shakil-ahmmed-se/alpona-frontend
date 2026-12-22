/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SimulatedGatewayOutcome } from '../../../features/payments/stateMachine';
import type {
  CheckoutInput,
  CustomerProfileUpdateInput,
  OutletCreateInput,
  PlatformSettingsPatchInput,
  ProductCreateWithVariantsInput,
  StaffQuickOrderInput,
  StaffUserInput,
  StockAdjustmentInput,
  StockTransferCreateInput,
} from '../../../shared/schemas/domain';
import type {
  AuditLog,
  AuthContext,
  Category,
  CourierPartner,
  Customer,
  DeliveryZone,
  InventoryItem,
  Invoice,
  Order,
  OrderFulfillmentStatus,
  Outlet,
  PaymentAttempt,
  PaymentProviderCode,
  Poisha,
  Product,
  Refund,
  Role,
  Shipment,
  StockMovement,
  StockTransfer,
  StockTransferStatus,
  User,
  Variant,
} from '../../../shared/types/domain';
import type {
  AuthRepository,
  CustomerRepository,
  InventoryRepository,
  OrderFilterParams,
  OrderRepository,
  OrderTrackingBundle,
  PlatformSettings,
  ProductDetailAggregate,
  ProductFilterParams,
  ProductListResult,
  ProductRepository,
  SettingsRepository,
} from '../interfaces';
import {
  buildOrderListQuery,
  buildOutletScopeQuery,
  buildProductListQuery,
} from './httpQueryBuilders';

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '/api/v1';

async function requestJson<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as T;
}

export class HttpAuthRepository implements AuthRepository {
  login(email: string, password: string): Promise<AuthContext> {
    return requestJson<AuthContext>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }
  getSession(): Promise<AuthContext | null> {
    return requestJson<AuthContext | null>('/auth/me').catch(() => null);
  }
  async logout(): Promise<void> {
    await requestJson('/auth/logout', { method: 'POST' }).catch(() => undefined);
  }
}

export class HttpProductRepository implements ProductRepository {
  list(params: ProductFilterParams): Promise<ProductListResult> {
    return requestJson(`/products${buildProductListQuery(params)}`);
  }
  getBySlug(slug: string): Promise<ProductDetailAggregate | null> {
    return requestJson(`/products/${encodeURIComponent(slug)}`);
  }
  listCategories(): Promise<Category[]> {
    return requestJson('/categories');
  }
  listCatalogIndex(): Promise<{ products: Product[]; variants: Variant[] }> {
    return requestJson('/catalog/index');
  }
  create(auth: AuthContext, input: Omit<Product, 'id' | 'createdAt'>): Promise<Product> {
    return requestJson('/products', { method: 'POST', body: JSON.stringify(input) }, auth.token);
  }
  createWithVariants(
    auth: AuthContext,
    input: ProductCreateWithVariantsInput,
  ): Promise<ProductDetailAggregate> {
    return requestJson(
      '/products/with-variants',
      { method: 'POST', body: JSON.stringify(input) },
      auth.token,
    );
  }
  update(auth: AuthContext, id: string, patch: Partial<Product>): Promise<Product> {
    return requestJson(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }, auth.token);
  }
}

export class HttpOrderRepository implements OrderRepository {
  list(auth: AuthContext, filters?: OrderFilterParams): Promise<Order[]> {
    return requestJson(`/orders${buildOrderListQuery(filters)}`, undefined, auth.token);
  }
  getById(auth: AuthContext, orderId: string): Promise<Order | null> {
    return requestJson(`/orders/${orderId}`, undefined, auth.token);
  }
  getOrderBundle(auth: AuthContext, orderId: string): Promise<OrderTrackingBundle | null> {
    return requestJson<OrderTrackingBundle>(`/orders/${orderId}/bundle`, undefined, auth.token);
  }
  createCheckoutOrder(
    input: CheckoutInput,
    staffAuth?: AuthContext,
  ): Promise<{ order: Order; initialAttempt: PaymentAttempt | null }> {
    return requestJson(
      '/checkout',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': input.idempotencyKey },
        body: JSON.stringify(input),
      },
      staffAuth?.token,
    );
  }
  createStaffOrder(auth: AuthContext, input: StaffQuickOrderInput): Promise<OrderTrackingBundle> {
    return requestJson(
      '/orders/staff',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': input.idempotencyKey },
        body: JSON.stringify(input),
      },
      auth.token,
    );
  }
  collectCodPayment(auth: AuthContext, orderId: string): Promise<Order> {
    return requestJson(`/orders/${orderId}/collect-cod`, { method: 'POST' }, auth.token);
  }
  transitionStatus(
    auth: AuthContext,
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
  ): Promise<Order> {
    return requestJson(
      `/orders/${orderId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      auth.token,
    );
  }
  verifyPayment(
    orderId: string,
    attemptId: string,
    outcome?: SimulatedGatewayOutcome,
  ): Promise<{ order: Order; attempt: PaymentAttempt }> {
    return requestJson('/payments/verify', {
      method: 'POST',
      body: JSON.stringify({ orderId, attemptId, outcome }),
    });
  }
  retryPayment(
    orderId: string,
    nextPaymentMethod?: PaymentProviderCode,
  ): Promise<{ order: Order; attempt: PaymentAttempt | null }> {
    return requestJson('/payments/retry', {
      method: 'POST',
      body: JSON.stringify({ orderId, nextPaymentMethod }),
    });
  }
  trackByOrderNumber(orderNumber: string, phone: string): Promise<OrderTrackingBundle | null> {
    const qs = new URLSearchParams({ orderNumber, phone });
    return requestJson<OrderTrackingBundle>(`/orders/track?${qs.toString()}`).catch(() => null);
  }
  cancelCustomerOrder(
    orderNumber: string,
    phone: string,
    reason?: string,
  ): Promise<OrderTrackingBundle> {
    return requestJson<OrderTrackingBundle>('/orders/track/cancel', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, phone, reason }),
    });
  }
  issueRefund(
    auth: AuthContext,
    orderId: string,
    amountPoisha: Poisha,
    reason: string,
    restock = true,
  ): Promise<Refund> {
    return requestJson(
      `/orders/${orderId}/refund`,
      { method: 'POST', body: JSON.stringify({ amountPoisha, reason, restock }) },
      auth.token,
    );
  }
  listShipments(auth: AuthContext, outletId?: string): Promise<Shipment[]> {
    return requestJson(`/shipments${buildOutletScopeQuery(outletId)}`, undefined, auth.token);
  }
  bookCourier(
    auth: AuthContext,
    orderId: string,
    courierPartner: CourierPartner,
  ): Promise<Shipment> {
    return requestJson(
      `/orders/${orderId}/courier`,
      { method: 'POST', body: JSON.stringify({ courierPartner }) },
      auth.token,
    );
  }
  reconcileCourierCod(
    auth: AuthContext,
    orderId: string,
  ): Promise<{ order: Order; shipment: Shipment }> {
    return requestJson(`/orders/${orderId}/reconcile-cod`, { method: 'POST' }, auth.token);
  }
  getInvoice(auth: AuthContext, orderId: string): Promise<Invoice | null> {
    return requestJson(`/invoices/${orderId}`, undefined, auth.token);
  }
}

export class HttpInventoryRepository implements InventoryRepository {
  listByOutlet(auth: AuthContext, outletId?: string): Promise<InventoryItem[]> {
    return requestJson(`/inventory${buildOutletScopeQuery(outletId)}`, undefined, auth.token);
  }
  listMovements(auth: AuthContext, outletId?: string): Promise<StockMovement[]> {
    return requestJson(`/inventory/movements${buildOutletScopeQuery(outletId)}`, undefined, auth.token);
  }
  adjust(auth: AuthContext, input: StockAdjustmentInput): Promise<InventoryItem> {
    return requestJson('/inventory/adjust', { method: 'POST', body: JSON.stringify(input) }, auth.token);
  }
  listTransfers(auth: AuthContext, outletId?: string): Promise<StockTransfer[]> {
    return requestJson(`/inventory/transfers${buildOutletScopeQuery(outletId)}`, undefined, auth.token);
  }
  requestTransfer(auth: AuthContext, input: StockTransferCreateInput): Promise<StockTransfer> {
    return requestJson('/inventory/transfers', { method: 'POST', body: JSON.stringify(input) }, auth.token);
  }
  transitionTransfer(
    auth: AuthContext,
    transferId: string,
    nextStatus: StockTransferStatus,
  ): Promise<StockTransfer> {
    return requestJson(
      `/inventory/transfers/${transferId}/transition`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      auth.token,
    );
  }
}

export class HttpCustomerRepository implements CustomerRepository {
  list(auth: AuthContext, query?: string): Promise<Customer[]> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return requestJson(`/customers${qs}`, undefined, auth.token);
  }
  findByPhone(auth: AuthContext, phone: string): Promise<Customer | null> {
    return requestJson(`/customers/by-phone/${encodeURIComponent(phone)}`, undefined, auth.token);
  }
  updateProfile(
    auth: AuthContext,
    customerId: string,
    patch: CustomerProfileUpdateInput,
  ): Promise<Customer> {
    return requestJson(
      `/customers/${customerId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      auth.token,
    );
  }
  setBlocked(
    auth: AuthContext,
    customerId: string,
    isBlocked: boolean,
    reason: string | null,
  ): Promise<Customer> {
    return requestJson(
      `/customers/${customerId}/block`,
      { method: 'PATCH', body: JSON.stringify({ isBlocked, reason }) },
      auth.token,
    );
  }
}

export class HttpSettingsRepository implements SettingsRepository {
  listOutlets(): Promise<Outlet[]> {
    return requestJson('/outlets');
  }
  listDeliveryZones(): Promise<DeliveryZone[]> {
    return requestJson('/delivery-zones');
  }
  getPlatformSettings(): Promise<PlatformSettings> {
    return requestJson('/settings');
  }
  updatePlatformSettings(
    auth: AuthContext,
    patch: PlatformSettingsPatchInput,
  ): Promise<PlatformSettings> {
    return requestJson('/settings', { method: 'PATCH', body: JSON.stringify(patch) }, auth.token);
  }
  createOutlet(auth: AuthContext, input: OutletCreateInput): Promise<Outlet> {
    return requestJson('/outlets', { method: 'POST', body: JSON.stringify(input) }, auth.token);
  }
  toggleOutletActive(auth: AuthContext, outletId: string, isActive: boolean): Promise<Outlet> {
    return requestJson(
      `/outlets/${outletId}`,
      { method: 'PATCH', body: JSON.stringify({ isActive }) },
      auth.token,
    );
  }
  updateDeliveryZone(
    auth: AuthContext,
    zoneId: string,
    patch: { feePoisha: Poisha; freeAbovePoisha: Poisha | null },
  ): Promise<DeliveryZone> {
    return requestJson(
      `/delivery-zones/${zoneId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      auth.token,
    );
  }
  listStaff(auth: AuthContext): Promise<User[]> {
    return requestJson('/staff', undefined, auth.token);
  }
  createStaff(auth: AuthContext, input: StaffUserInput): Promise<User> {
    return requestJson('/staff', { method: 'POST', body: JSON.stringify(input) }, auth.token);
  }
  updateStaff(
    auth: AuthContext,
    userId: string,
    patch: { role?: Role; outletIds?: string[]; isActive?: boolean },
  ): Promise<User> {
    return requestJson(`/staff/${userId}`, { method: 'PATCH', body: JSON.stringify(patch) }, auth.token);
  }
  listAuditLogs(auth: AuthContext): Promise<AuditLog[]> {
    return requestJson('/audit-logs', undefined, auth.token);
  }
}
