/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentAttemptStatus,
  PaymentProviderCode,
  Role,
} from '../../../shared/types/domain';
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
  Outlet,
  PaymentAttempt,
  Poisha,
  Product,
  ProductImage,
  Refund,
  Shipment,
  StockMovement,
  StockTransfer,
  StockTransferStatus,
  User,
  Variant,
  WishlistItem,
} from '../../../shared/types/domain';
import type {
  AuthRepository,
  CartRepository,
  CartValidateInput,
  CartValidateResult,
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
  WishlistRepository,
} from '../interfaces';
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
import type { SimulatedGatewayOutcome } from '../../../features/payments/stateMachine';
import {
  buildOrderListQuery,
  buildOutletScopeQuery,
  buildProductListQuery,
} from './httpQueryBuilders';
import { mockDbStore } from '../../mockDb';

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '/api/v1';

const apiCache = new Map<string, { value: unknown; expiresAt: number }>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = 5 * 60 * 1000): T {
  apiCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    apiCache.clear();
    return;
  }
  for (const key of apiCache.keys()) {
    if (key.startsWith(prefix)) {
      apiCache.delete(key);
    }
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = mockDbStore.loadSession()?.token;
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401 && token) {
    mockDbStore.saveSession(null);
  }
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

function buildAuthContext(accessToken: string, user: unknown): AuthContext {
  return {
    user: user as any,
    token: accessToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/* --------------------------- backend → frontend mappers --------------------------- */

const PAYMENT_METHOD_MAP: Record<string, PaymentProviderCode> = {
  BKASH: PaymentProviderCode.Bkash,
  SSLCOMMERZ: PaymentProviderCode.SslCommerz,
  COD: PaymentProviderCode.Cod,
};
const PAYMENT_STATUS_MAP: Record<string, OrderPaymentStatus> = {
  UNPAID: OrderPaymentStatus.PendingPayment,
  PAID: OrderPaymentStatus.Paid,
  REFUNDED: OrderPaymentStatus.Refunded,
};
const FULFILLMENT_STATUS_MAP: Record<string, OrderFulfillmentStatus> = {
  PENDING_PAYMENT: OrderFulfillmentStatus.Pending,
  CONFIRMED: OrderFulfillmentStatus.Confirmed,
  PACKED: OrderFulfillmentStatus.Packed,
  DISPATCHED: OrderFulfillmentStatus.Shipped,
  DELIVERED: OrderFulfillmentStatus.Delivered,
  CANCELLED: OrderFulfillmentStatus.Cancelled,
  RETURNED: OrderFulfillmentStatus.Returned,
  REFUNDED: OrderFulfillmentStatus.Refunded,
};

function mapOrderChannel(channel: string): Order['channel'] {
  switch (channel) {
    case 'POS':
      return OrderChannel.Pos;
    case 'SOCIAL':
      return OrderChannel.Whatsapp;
    default:
      return OrderChannel.Web;
  }
}

function mapBackendOrderItem(item: any): Order['items'][number] {
  return {
    id: item.id,
    orderId: item.orderId,
    variantId: item.variantId,
    sku: item.sku,
    productName: item.productNameEn,
    colorName: item.color,
    size: item.size,
    qty: item.quantity,
    unitPricePoisha: item.unitPricePoisha,
    lineTotalPoisha: item.lineTotalPoisha,
  };
}

function mapBackendOrder(order: any): Order {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    idempotencyKey: '',
    outletId: order.outletId,
    customerId: order.customerId,
    staffId: null,
    channel: mapOrderChannel(order.channel),
    utmSource: null,
    deliveryMethod: DeliveryMethod.HomeDelivery,
    deliveryZoneId: order.deliveryZoneId ?? null,
    shippingAddress: {
      recipientName: order.shippingAddress?.name ?? '',
      phone: order.shippingAddress?.phone ?? '',
      division: order.shippingAddress?.division ?? '',
      district: order.shippingAddress?.district ?? '',
      upazila: order.shippingAddress?.upazila ?? '',
      streetLine: order.shippingAddress?.streetAddress ?? '',
    },
    deliveryNotes: '',
    paymentMethod: PAYMENT_METHOD_MAP[order.paymentMethod] ?? PaymentProviderCode.Cod,
    paymentStatus: PAYMENT_STATUS_MAP[order.paymentStatus] ?? OrderPaymentStatus.PendingPayment,
    fulfillmentStatus: FULFILLMENT_STATUS_MAP[order.status] ?? OrderFulfillmentStatus.Pending,
    subtotalPoisha: order.subtotalPoisha,
    discountPoisha: order.discountPoisha,
    vatPoisha: order.vatPoisha,
    deliveryFeePoisha: order.deliveryFeePoisha,
    grandTotalPoisha: order.grandTotalPoisha,
    couponCode: order.couponCode ?? null,
    reservationExpiresAt: null,
    items: (order.items ?? []).map(mapBackendOrderItem),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function mapBackendPaymentAttempt(attempt: any): PaymentAttempt {
  return {
    id: attempt.id,
    orderId: attempt.orderId,
    provider: PAYMENT_METHOD_MAP[attempt.method] ?? PaymentProviderCode.Cod,
    attemptStatus:
      attempt.status === 'PAID'
        ? PaymentAttemptStatus.Success
        : attempt.status === 'FAILED'
          ? PaymentAttemptStatus.Failed
          : attempt.status === 'PENDING_GATEWAY'
            ? PaymentAttemptStatus.Pending
            : PaymentAttemptStatus.Initiated,
    amountPoisha: attempt.amountPoisha,
    gatewayPaymentId: attempt.gatewayPaymentId ?? null,
    trxId: attempt.trxId ?? null,
    failureReason: null,
    createdAt: attempt.createdAt,
    updatedAt: attempt.updatedAt,
  };
}

function mapBackendProduct(p: any, categoryMap: Map<string, Category>): Product {
  return {
    id: p.id,
    categoryId: p.categoryId,
    slug: p.slug,
    nameEn: p.nameEn,
    nameBn: p.nameBn,
    brand: p.brand ?? 'Alpona',
    fabric: p.fabric ?? 'Cotton',
    descriptionEn: p.descriptionEn,
    descriptionBn: p.descriptionBn,
    basePricePoisha: p.basePricePoisha,
    discountPricePoisha:
      typeof p.salePricePoisha === 'number' ? p.salePricePoisha : null,
    rating: typeof p.rating === 'number' ? p.rating : 4.5,
    tags: Array.isArray(p.tags) ? p.tags : [],
    isPublished: p.isActive ?? true,
    createdAt: p.createdAt,
  };
}

function mapBackendVariant(v: any): Variant {
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    colorName: v.color,
    colorHex: v.colorHex ?? '#000000',
    size: v.size,
    priceOverridePoisha:
      typeof v.salePricePoisha === 'number' ? v.salePricePoisha : null,
    costPoisha: typeof v.costPoisha === 'number' ? v.costPoisha : 0,
  };
}

function mapBackendInventory(i: any): InventoryItem {
  return {
    variantId: i.variantId,
    outletId: i.outletId,
    onHand: i.onHand,
    reserved: i.reserved,
    reorderLevel: i.reorderLevel ?? 3,
    updatedAt: i.updatedAt,
  };
}

function mapBackendImages(productId: string, images: string[]): ProductImage[] {
  return (images ?? []).map((url, idx) => ({
    id: `img-${productId}-${idx}`,
    productId,
    colorName: 'Default',
    colorHex: '#000000',
    url,
    altText: '',
    sortOrder: idx,
  }));
}

/* ================================================================================ */

export class HttpAuthRepository implements AuthRepository {
  async login(email: string, password: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: unknown }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ emailOrPhone: email, password }),
      },
    );
    const auth = buildAuthContext(result.accessToken, result.user);
    mockDbStore.saveSession(auth);
    return auth;
  }

  async getSession(): Promise<AuthContext | null> {
    const stored = mockDbStore.loadSession();
    if (!stored) return null;
    try {
      const me = await requestJson<{
        id: string;
        name: string;
        email?: string;
        phone?: string;
        role: string;
        outletIds: string[];
      }>('/auth/me');
      const auth: AuthContext = {
        user: {
          id: me.id,
          email: me.email ?? '',
          phone: me.phone ?? '',
          name: me.name,
          role: me.role as Role,
          outletIds: me.outletIds ?? [],
          isActive: true,
          createdAt: new Date().toISOString(),
        },
        token: stored.token,
        expiresAt: stored.expiresAt,
      };
      mockDbStore.saveSession(auth);
      return auth;
    } catch {
      mockDbStore.saveSession(null);
      return null;
    }
  }

  async logout(): Promise<void> {
    await requestJson('/auth/logout', { method: 'POST' }).catch(() => undefined);
    mockDbStore.saveSession(null);
  }
}

export class HttpProductRepository implements ProductRepository {
  async list(params: ProductFilterParams): Promise<ProductListResult> {
    const raw = await requestJson<{
      data: any[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/products${buildProductListQuery(params)}`);
    const categories = await requestJson<Category[]>('/categories');
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const stockByProduct: Record<string, any> = {};
    for (const p of raw.data) {
      const available = (p.variants ?? []).reduce(
        (s: number, v: any) => s + (v.availableStock ?? 0),
        0,
      );
      stockByProduct[p.id] = { totalAvailable: available };
    }
    return {
      items: raw.data.map((p) => mapBackendProduct(p, categoryMap)),
      total: raw.total,
      stockByProduct,
    };
  }

  async getBySlug(slug: string, signal?: AbortSignal): Promise<ProductDetailAggregate | null> {
    if (!slug || slug === 'undefined') return null;
    try {
      const [raw, categories] = await Promise.all([
        requestJson<any>(`/products/${encodeURIComponent(slug)}`, { signal }),
        this.listCategories(),
      ]);
      if (!raw) return null;
      const rawProduct = raw.product ?? raw;
      const categoryMap = new Map(categories.map((c) => [c.id, c]));
      const product = mapBackendProduct(rawProduct, categoryMap);
      const category =
        categoryMap.get(product.categoryId) ?? {
          id: product.categoryId,
          parentId: null,
          slug: product.categoryId,
          nameEn: product.nameEn,
          nameBn: product.nameBn,
          sortOrder: 0,
        };
      return {
        product,
        category,
        images: mapBackendImages(product.id, rawProduct.images ?? raw.images),
        variants: (raw.variants ?? []).map(mapBackendVariant),
        inventory: (raw.variants ?? []).map((v: any) => ({
        variantId: v.id,
        outletId: 'out-dhanmondi',
        onHand: v.availableStock ?? 0,
        reserved: 0,
        reorderLevel: 3,
        updatedAt: new Date().toISOString(),
      })),
      };
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('API 404:')) {
        return null;
      }
      throw err;
    }
  }

  async getRelated(slug: string, limit = 3, signal?: AbortSignal): Promise<Product[]> {
    if (!slug || slug === 'undefined') return [];
    const [rawItems, categories] = await Promise.all([
      requestJson<any[]>(`/products/${encodeURIComponent(slug)}/related?limit=${limit}`, { signal }),
      this.listCategories(),
    ]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    return (rawItems ?? []).map((p) => mapBackendProduct(p, categoryMap));
  }

  async listCategories(): Promise<Category[]> {
    const cached = getCached<Category[]>('categories');
    if (cached) return cached;
    const data = await requestJson<any[]>('/categories');
    const mapped = data.map((c) => ({
      id: c.id,
      parentId: c.parentId ?? null,
      slug: c.slug,
      nameEn: c.nameEn,
      nameBn: c.nameBn,
      sortOrder: c.sortOrder ?? 0,
    }));
    return setCached('categories', mapped);
  }

  async getBatch(ids: string[]): Promise<ProductDetailAggregate[]> {
    if (ids.length === 0) return [];
    const raw = await requestJson<any[]>(
      `/products/batch?ids=${encodeURIComponent(ids.join(','))}`,
    );
    const categories = await this.listCategories();
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    return raw.map((r) => {
      const product = mapBackendProduct(r, categoryMap);
      const category =
        categoryMap.get(product.categoryId) ?? {
          id: product.categoryId,
          parentId: null,
          slug: product.categoryId,
          nameEn: product.nameEn,
          nameBn: product.nameBn,
          sortOrder: 0,
        };
    return {
      product,
      category,
      images: mapBackendImages(product.id, r.images),
      variants: (r.variants ?? []).map(mapBackendVariant),
      inventory: (r.variants ?? []).map((v: any) => ({
        variantId: v.id,
        outletId: 'out-dhanmondi',
        onHand: v.availableStock ?? 0,
        reserved: 0,
        reorderLevel: 3,
        updatedAt: new Date().toISOString(),
      })),
    };
    });
  }

  async listCatalogIndex(): Promise<{ products: Product[]; variants: Variant[] }> {
    const raw = await requestJson<{
      categories: Category[];
      outlets: Outlet[];
      colors: string[];
      sizes: string[];
      products?: any[];
      variants?: any[];
    }>('/catalog/index');
    const categoryMap = new Map((raw.categories ?? []).map((c: any) => [c.id, c]));
    // normalize categories
    const cats = (raw.categories ?? []).map((c: any) => ({
      id: c.id,
      parentId: c.parentId ?? null,
      slug: c.slug,
      nameEn: c.nameEn,
      nameBn: c.nameBn,
      sortOrder: c.sortOrder ?? 0,
    }));
    const catMap = new Map(cats.map((c) => [c.id, c]));
    const products = (raw.products ?? []).map((p: any) => mapBackendProduct(p, catMap));
    const variants = (raw.variants ?? []).map(mapBackendVariant);
    return { products, variants };
  }

  create(auth: AuthContext, input: Omit<Product, 'id' | 'createdAt'>): Promise<Product> {
    return requestJson('/products', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  createWithVariants(
    auth: AuthContext,
    input: ProductCreateWithVariantsInput,
  ): Promise<ProductDetailAggregate> {
    return requestJson(
      '/products/with-variants',
      { method: 'POST', body: JSON.stringify(input) },
    );
  }

  update(auth: AuthContext, id: string, patch: Partial<Product>): Promise<Product> {
    return requestJson(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }
}

export class HttpOrderRepository implements OrderRepository {
  async list(auth: AuthContext, filters?: OrderFilterParams): Promise<Order[]> {
    const raw = await requestJson<any[]>(`/orders${buildOrderListQuery(filters)}`);
    return raw.map(mapBackendOrder);
  }

  async getById(auth: AuthContext, orderId: string): Promise<Order | null> {
    try {
      const raw = await requestJson<any>(`/orders/${orderId}`);
      return mapBackendOrder(raw);
    } catch {
      return null;
    }
  }

  async getOrderBundle(auth: AuthContext, orderId: string): Promise<OrderTrackingBundle | null> {
    const raw = await requestJson<any>(`/orders/${orderId}/bundle`);
    return raw ? mapBundle(raw) : null;
  }

  async createCheckoutOrder(
    input: CheckoutInput,
    staffAuth?: AuthContext,
  ): Promise<{ order: Order; initialAttempt: PaymentAttempt | null }> {
    const backendBody = {
      outletId: input.outletId,
      items: input.items.map((i) => ({ sku: i.variantSku, quantity: i.qty })),
      paymentMethod:
        PAYMENT_METHOD_MAP[input.paymentMethod] ??
        PaymentProviderCode.Cod,
      couponCode: input.couponCode ?? undefined,
      deliveryZoneId: input.deliveryZoneId ?? undefined,
      shippingAddress: {
        name: input.shippingAddress.recipientName,
        phone: input.shippingAddress.phone,
        division: input.shippingAddress.division,
        district: input.shippingAddress.district,
        upazila: input.shippingAddress.upazila,
        streetAddress: input.shippingAddress.streetLine,
      },
    };
    const result = await requestJson<{
      order: any;
      items: any[];
      paymentAttempt: any | null;
    }>('/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify(backendBody),
    });
    return {
      order: mapBackendOrder(result.order),
      initialAttempt: result.paymentAttempt
        ? mapBackendPaymentAttempt(result.paymentAttempt)
        : null,
    };
  }

  async createStaffOrder(auth: AuthContext, input: StaffQuickOrderInput): Promise<OrderTrackingBundle> {
    return requestJson(
      '/orders/staff',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': input.idempotencyKey },
        body: JSON.stringify(input),
      },
    );
  }

  async collectCodPayment(auth: AuthContext, orderId: string): Promise<Order> {
    return requestJson(`/orders/${orderId}/collect-cod`, { method: 'POST' });
  }

  async transitionStatus(
    auth: AuthContext,
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
  ): Promise<Order> {
    return requestJson(
      `/orders/${orderId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
    );
  }

  async verifyPayment(
    orderId: string,
    attemptId: string,
    outcome?: SimulatedGatewayOutcome,
  ): Promise<{ order: Order; attempt: PaymentAttempt }> {
    return requestJson('/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        paymentAttemptId: attemptId,
        trxId: `TRX-${Date.now()}`,
        amountPoisha: 0,
      }),
    });
  }

  async retryPayment(
    orderId: string,
    nextPaymentMethod?: PaymentProviderCode,
  ): Promise<{ order: Order; attempt: PaymentAttempt | null }> {
    return requestJson('/payments/retry', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
  }

  async trackByOrderNumber(orderNumber: string, phone: string): Promise<OrderTrackingBundle | null> {
    const qs = new URLSearchParams({ orderNumber, phone });
    return requestJson<OrderTrackingBundle>(`/orders/track?${qs.toString()}`).catch(() => null);
  }

  async cancelCustomerOrder(
    orderNumber: string,
    phone: string,
    reason?: string,
  ): Promise<OrderTrackingBundle> {
    return requestJson<OrderTrackingBundle>('/orders/track/cancel', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, phone, reason }),
    });
  }

  async issueRefund(
    auth: AuthContext,
    orderId: string,
    amountPoisha: Poisha,
    reason: string,
    restock = true,
  ): Promise<Refund> {
    return requestJson(
      `/orders/${orderId}/refund`,
      { method: 'POST', body: JSON.stringify({ amountPoisha, reason, restock }) },
    );
  }

  async listShipments(auth: AuthContext, outletId?: string): Promise<Shipment[]> {
    return requestJson<Shipment[]>(`/shipments${buildOutletScopeQuery(outletId)}`);
  }

  async bookCourier(
    auth: AuthContext,
    orderId: string,
    courierPartner: CourierPartner,
  ): Promise<Shipment> {
    return requestJson(
      `/orders/${orderId}/courier`,
      { method: 'POST', body: JSON.stringify({ courierPartner }) },
    );
  }

  async reconcileCourierCod(
    auth: AuthContext,
    orderId: string,
  ): Promise<{ order: Order; shipment: Shipment }> {
    return requestJson(`/orders/${orderId}/reconcile-cod`, { method: 'POST' });
  }

  async getInvoice(auth: AuthContext, orderId: string): Promise<Invoice | null> {
    return requestJson(`/invoices/${orderId}`);
  }
}

function mapBundle(raw: any): OrderTrackingBundle {
  return {
    order: mapBackendOrder(raw.order),
    outlet: raw.outlet,
    attempts: (raw.attempts ?? []).map(mapBackendPaymentAttempt),
    invoice: raw.invoice ?? null,
    shipment: raw.shipment ?? null,
  };
}

export class HttpInventoryRepository implements InventoryRepository {
  async listByOutlet(auth: AuthContext, outletId?: string): Promise<InventoryItem[]> {
    const raw = await requestJson<any[]>(`/inventory${buildOutletScopeQuery(outletId)}`);
    return raw.map(mapBackendInventory);
  }
  async listMovements(auth: AuthContext, outletId?: string): Promise<StockMovement[]> {
    return requestJson<StockMovement[]>(`/inventory/movements${buildOutletScopeQuery(outletId)}`);
  }
  async adjust(auth: AuthContext, input: StockAdjustmentInput): Promise<InventoryItem> {
    return requestJson('/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
  async listTransfers(auth: AuthContext, outletId?: string): Promise<StockTransfer[]> {
    return requestJson<StockTransfer[]>(`/inventory/transfers${buildOutletScopeQuery(outletId)}`);
  }
  async requestTransfer(auth: AuthContext, input: StockTransferCreateInput): Promise<StockTransfer> {
    return requestJson('/inventory/transfers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
  async transitionTransfer(
    auth: AuthContext,
    transferId: string,
    nextStatus: StockTransferStatus,
  ): Promise<StockTransfer> {
    return requestJson(
      `/inventory/transfers/${transferId}/transition`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
    );
  }
}

export class HttpCustomerRepository implements CustomerRepository {
  async list(auth: AuthContext, query?: string): Promise<Customer[]> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return requestJson<Customer[]>(`/customers${qs}`);
  }
  async findByPhone(auth: AuthContext, phone: string): Promise<Customer | null> {
    return requestJson<Customer | null>(
      `/customers/by-phone/${encodeURIComponent(phone)}`,
    ).catch(() => null);
  }
  async updateProfile(
    auth: AuthContext,
    customerId: string,
    patch: CustomerProfileUpdateInput,
  ): Promise<Customer> {
    return requestJson(
      `/customers/${customerId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    );
  }
  async setBlocked(
    auth: AuthContext,
    customerId: string,
    isBlocked: boolean,
    reason: string | null,
  ): Promise<Customer> {
    return requestJson(
      `/customers/${customerId}/block`,
      { method: 'PATCH', body: JSON.stringify({ isBlocked, reason }) },
    );
  }
}

export class HttpSettingsRepository implements SettingsRepository {
  async listOutlets(): Promise<Outlet[]> {
    const cached = getCached<Outlet[]>('outlets');
    if (cached) return cached;
    return setCached('outlets', await requestJson<Outlet[]>('/outlets'));
  }
  async listDeliveryZones(): Promise<DeliveryZone[]> {
    const cached = getCached<DeliveryZone[]>('deliveryZones');
    if (cached) return cached;
    return setCached('deliveryZones', await requestJson<DeliveryZone[]>('/delivery-zones'));
  }
  async getPlatformSettings(): Promise<PlatformSettings> {
    return requestJson('/settings');
  }
  async updatePlatformSettings(
    auth: AuthContext,
    patch: PlatformSettingsPatchInput,
  ): Promise<PlatformSettings> {
    return requestJson('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }
  async createOutlet(auth: AuthContext, input: OutletCreateInput): Promise<Outlet> {
    const created = await requestJson<Outlet>('/outlets', { method: 'POST', body: JSON.stringify(input) });
    invalidateApiCache('outlets');
    return created;
  }
  async toggleOutletActive(auth: AuthContext, outletId: string, isActive: boolean): Promise<Outlet> {
    const updated = await requestJson<Outlet>(`/outlets/${outletId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    invalidateApiCache('outlets');
    return updated;
  }
  async updateDeliveryZone(
    auth: AuthContext,
    zoneId: string,
    patch: { feePoisha: Poisha; freeAbovePoisha: Poisha | null },
  ): Promise<DeliveryZone> {
    const updated = await requestJson<DeliveryZone>(
      `/delivery-zones/${zoneId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    );
    invalidateApiCache('deliveryZones');
    return updated;
  }
  async listStaff(auth: AuthContext): Promise<User[]> {
    return requestJson<User[]>('/staff');
  }
  async createStaff(auth: AuthContext, input: StaffUserInput): Promise<User> {
    return requestJson('/staff', { method: 'POST', body: JSON.stringify(input) });
  }
  async updateStaff(
    auth: AuthContext,
    userId: string,
    patch: { role?: Role; outletIds?: string[]; isActive?: boolean },
  ): Promise<User> {
    return requestJson(`/staff/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }
  async listAuditLogs(auth: AuthContext): Promise<AuditLog[]> {
    return requestJson<AuditLog[]>('/audit-logs');
  }
}

export class HttpCartRepository implements CartRepository {
  async validate(input: CartValidateInput): Promise<CartValidateResult> {
    return requestJson<CartValidateResult>('/cart/validate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}

export class HttpWishlistRepository implements WishlistRepository {
  async list(auth: AuthContext): Promise<WishlistItem[]> {
    const raw = await requestJson<any[]>('/wishlist');
    return raw.map((w) => ({ id: w.id, productId: w.productId, createdAt: w.createdAt }));
  }
  async add(auth: AuthContext, productId: string): Promise<void> {
    await requestJson('/wishlist', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    });
  }
  async remove(auth: AuthContext, productId: string): Promise<void> {
    await requestJson(`/wishlist/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
  }
}
