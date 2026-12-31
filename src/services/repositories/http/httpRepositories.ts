/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CONTACT_MESSAGE_STATUSES,
  CourierPartner,
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentAttemptStatus,
  PaymentProviderCode,
  RETURN_REQUEST_STATUSES,
  Role,
  SOCIAL_CHANNELS,
  StockTransferStatus,
} from '../../../shared/types/domain';
import type {
  AuditLog,
  AuthContext,
  Category,
  ContactAssignee,
  ContactMessage,
  ContactMessageAdminFilters,
  ContactMessageListResult,
  ContactMessageStatus,
  ContactMessageSubmitInput,
  ContactMessageSubmitResult,
  Coupon,
  Campaign,
  CampaignCreateInput,
  CreateReturnRequestInput,
  CreateReviewInput,
  Customer,
  CustomerAddress,
  DeliveryZone,
  InventoryItem,
  Invoice,
  LoyaltyAccount,
  LoyaltyEntry,
  NewsletterSubscribeResult,
  NewsletterSubscriber,
  Order,
  Outlet,
  PaymentAttempt,
  Poisha,
  Product,
  ProductImage,
  Refund,
  ReturnRequest,
  ReturnRequestStatus,
  Review,
  Shipment,
  SocialAccount,
  SocialCannedReply,
  SocialCannedReplyInput,
  SocialChannel,
  SocialChannelStatus,
  SocialConversation,
  SocialConversationDetail,
  SocialConversationFilters,
  SocialConversationSource,
  SocialConversationStatus,
  SocialCreateConversationInput,
  SocialListResult,
  SocialMessage,
  SocialMessageStatus,
  SocialNote,
  SocialProductMatch,
  SocialReplyResult,
  SocialStatus,
  SocialUpdateConversationInput,
  StockMovement,
  StockMovementReason,
  StockTransfer,
  User,
  Variant,
  WishlistItem,
} from '../../../shared/types/domain';
import type {
  AuthRepository,
  CartRepository,
  CartValidateInput,
  CartValidateResult,
  ContactRepository,
  CouponCreateInput,
  CustomerAddressInput,
  CustomerRepository,
  InventoryRepository,
  NewsletterRepository,
  OrderFilterParams,
  OrderRepository,
  OrderTrackingBundle,
  OtpSendResult,
  PlatformSettings,
  ProductDetailAggregate,
  ProductFilterParams,
  ProductListResult,
  ProductRepository,
  ReturnRepository,
  ReviewAdminFilters,
  ReviewRepository,
  SettingsRepository,
  SocialInboxRepository,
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
import { LOW_STOCK_THRESHOLD, type ProductStockInfo } from '../../../features/catalog/searchAndStock';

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

export async function initiateSslCommerzPayment(orderId: string): Promise<{ redirectUrl: string }> {
  return requestJson<{ redirectUrl: string }>('/payments/initiate', {
    method: 'POST',
    body: JSON.stringify({ orderId }),
  });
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
  const method = String(init?.method ?? 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 3 : 1;
  let res: Response | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
      if (res.ok || res.status < 500 || attempt === maxAttempts) break;
    } catch (error) {
      if (attempt === maxAttempts) throw error;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 250 * 2 ** (attempt - 1)));
  }
  if (!res) throw new Error('Network request failed');
  if (res.status === 401 && token) {
    mockDbStore.saveSession(null);
  }
  if (!res.ok) {
    const rawText = await res.text();
    let message = rawText || res.statusText || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(rawText) as { message?: unknown };
      if (Array.isArray(parsed.message)) {
        message = parsed.message.join('; ');
      } else if (typeof parsed.message === 'string') {
        message = parsed.message;
      }
    } catch {
      // Response body is not JSON; keep the raw text.
    }
    throw new Error(`API ${res.status}: ${message}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

/* --------------------------- enum conversions --------------------------- */

type BackendPaymentMethod = 'BKASH' | 'SSLCOMMERZ' | 'COD';

function toBackendPaymentMethod(method: PaymentProviderCode | string): BackendPaymentMethod {
  switch (String(method).toLowerCase()) {
    case 'bkash':
      return 'BKASH';
    case 'sslcommerz':
      return 'SSLCOMMERZ';
    case 'cod':
      return 'COD';
    default:
      return 'COD';
  }
}

function fromBackendPaymentMethod(method: string | undefined): PaymentProviderCode {
  switch (String(method ?? '').toUpperCase()) {
    case 'BKASH':
      return PaymentProviderCode.Bkash;
    case 'SSLCOMMERZ':
      return PaymentProviderCode.SslCommerz;
    case 'COD':
      return PaymentProviderCode.Cod;
    default:
      // Already a frontend provider code?
      if (method === PaymentProviderCode.Bkash) return PaymentProviderCode.Bkash;
      if (method === PaymentProviderCode.SslCommerz) return PaymentProviderCode.SslCommerz;
      return PaymentProviderCode.Cod;
  }
}

const FULFILLMENT_STATUS_MAP: Record<string, OrderFulfillmentStatus> = {
  PENDING: OrderFulfillmentStatus.Pending,
  PENDING_PAYMENT: OrderFulfillmentStatus.Pending,
  CONFIRMED: OrderFulfillmentStatus.Confirmed,
  PACKED: OrderFulfillmentStatus.Packed,
  DISPATCHED: OrderFulfillmentStatus.Shipped,
  SHIPPED: OrderFulfillmentStatus.Shipped,
  DELIVERED: OrderFulfillmentStatus.Delivered,
  CANCELLED: OrderFulfillmentStatus.Cancelled,
  RETURNED: OrderFulfillmentStatus.Returned,
  REFUNDED: OrderFulfillmentStatus.Refunded,
};

function fromBackendFulfillmentStatus(status: string | undefined): OrderFulfillmentStatus {
  const key = String(status ?? '').toUpperCase();
  return FULFILLMENT_STATUS_MAP[key] ?? OrderFulfillmentStatus.Pending;
}

const TO_BACKEND_FULFILLMENT_STATUS: Record<OrderFulfillmentStatus, string> = {
  [OrderFulfillmentStatus.Pending]: 'PENDING_PAYMENT',
  [OrderFulfillmentStatus.Confirmed]: 'CONFIRMED',
  [OrderFulfillmentStatus.Packed]: 'PACKED',
  [OrderFulfillmentStatus.Shipped]: 'DISPATCHED',
  [OrderFulfillmentStatus.Delivered]: 'DELIVERED',
  [OrderFulfillmentStatus.Cancelled]: 'CANCELLED',
  [OrderFulfillmentStatus.Returned]: 'RETURNED',
  [OrderFulfillmentStatus.Refunded]: 'REFUNDED',
};

function toBackendOrderStatus(status: OrderFulfillmentStatus): string {
  return TO_BACKEND_FULFILLMENT_STATUS[status] ?? 'PENDING_PAYMENT';
}

const PAYMENT_STATUS_MAP: Record<string, OrderPaymentStatus> = {
  UNPAID: OrderPaymentStatus.PendingPayment,
  PENDING_PAYMENT: OrderPaymentStatus.PendingPayment,
  COD_PENDING: OrderPaymentStatus.CodPending,
  PAID: OrderPaymentStatus.Paid,
  PAYMENT_FAILED: OrderPaymentStatus.PaymentFailed,
  FAILED: OrderPaymentStatus.PaymentFailed,
  CANCELLED: OrderPaymentStatus.Cancelled,
  EXPIRED: OrderPaymentStatus.Expired,
  REFUNDED: OrderPaymentStatus.Refunded,
};

function fromBackendPaymentStatus(status: string | undefined): OrderPaymentStatus {
  return PAYMENT_STATUS_MAP[String(status ?? '').toUpperCase()] ?? OrderPaymentStatus.PendingPayment;
}

function mapOrderChannel(channel: string): Order['channel'] {
  switch (String(channel ?? '').toUpperCase()) {
    case 'POS':
      return OrderChannel.Pos;
    case 'SOCIAL':
    case 'SOCIAL_COMMERCE':
      return OrderChannel.Whatsapp;
    case 'FACEBOOK':
      return OrderChannel.Facebook;
    case 'WHATSAPP':
      return OrderChannel.Whatsapp;
    case 'INSTAGRAM':
      return OrderChannel.Instagram;
    case 'PHONE':
      return OrderChannel.Phone;
    default:
      return OrderChannel.Web;
  }
}

const TRANSFER_STATUS_MAP: Record<string, StockTransferStatus> = {
  REQUESTED: StockTransferStatus.Requested,
  APPROVED: StockTransferStatus.Approved,
  IN_TRANSIT: StockTransferStatus.InTransit,
  RECEIVED: StockTransferStatus.Received,
  REJECTED: StockTransferStatus.Rejected,
  CANCELLED: StockTransferStatus.Rejected,
};

function fromBackendTransferStatus(status: string | undefined): StockTransferStatus {
  const key = String(status ?? '').toUpperCase();
  return TRANSFER_STATUS_MAP[key] ?? StockTransferStatus.Requested;
}

const TO_BACKEND_TRANSFER_STATUS: Record<StockTransferStatus, string> = {
  [StockTransferStatus.Requested]: 'REQUESTED',
  [StockTransferStatus.Approved]: 'APPROVED',
  [StockTransferStatus.InTransit]: 'IN_TRANSIT',
  [StockTransferStatus.Received]: 'RECEIVED',
  [StockTransferStatus.Rejected]: 'REJECTED',
};

/* --------------------------- backend → frontend mappers --------------------------- */

function mapBackendOrderItem(item: any): Order['items'][number] {
  const qty = Number(item.quantity ?? item.qty ?? 0);
  const unitPricePoisha = Number(item.unitPricePoisha ?? 0);
  return {
    id: item.id,
    orderId: item.orderId,
    variantId: item.variantId,
    sku: item.sku,
    productName: item.productNameEn ?? item.productName ?? item.sku ?? '',
    colorName: item.color ?? item.colorName ?? '',
    size: item.size ?? '',
    qty,
    unitPricePoisha,
    lineTotalPoisha: Number(item.lineTotalPoisha ?? unitPricePoisha * qty),
  };
}

function mapBackendOrder(order: any, items?: any[]): Order {
  const rawItems = items ?? order.items ?? [];
  const paymentMethod = fromBackendPaymentMethod(order.paymentMethod);
  const rawPaymentStatus = String(order.paymentStatus ?? '').toUpperCase();
  // Backend COD orders stay UNPAID (or PARTIAL after a partial collection)
  // until fully collected; surface them as COD_PENDING so the UI shows the
  // "Pay on delivery" badge and the back-office "Collect COD" action.
  const paymentStatus =
    paymentMethod === PaymentProviderCode.Cod &&
    ['UNPAID', 'PENDING_PAYMENT', 'PARTIAL', 'COD_PENDING'].includes(rawPaymentStatus)
      ? OrderPaymentStatus.CodPending
      : fromBackendPaymentStatus(order.paymentStatus);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    idempotencyKey: order.idempotencyKey ?? '',
    outletId: order.outletId,
    customerId: order.customerId,
    staffId: order.createdByStaffId ?? null,
    channel: mapOrderChannel(order.channel),
    utmSource: order.utmSource ?? null,
    deliveryMethod:
      order.deliveryMethod === DeliveryMethod.OutletPickup
        ? DeliveryMethod.OutletPickup
        : DeliveryMethod.HomeDelivery,
    deliveryZoneId: order.deliveryZoneId ?? null,
    shippingAddress: {
      recipientName: order.shippingAddress?.name ?? '',
      phone: order.shippingAddress?.phone ?? '',
      division: order.shippingAddress?.division ?? '',
      district: order.shippingAddress?.district ?? '',
      upazila: order.shippingAddress?.upazila ?? '',
      streetLine: order.shippingAddress?.streetAddress ?? '',
    },
    deliveryNotes: order.deliveryNotes ?? '',
    paymentMethod,
    paymentStatus,
    fulfillmentStatus: fromBackendFulfillmentStatus(order.status),
    subtotalPoisha: Number(order.subtotalPoisha ?? 0),
    discountPoisha: Number(order.discountPoisha ?? 0),
    vatPoisha: Number(order.vatPoisha ?? 0),
    deliveryFeePoisha: Number(order.deliveryFeePoisha ?? 0),
    grandTotalPoisha: Number(order.grandTotalPoisha ?? 0),
    couponCode: order.couponCode ?? null,
    reservationExpiresAt:
      typeof order.reservationExpiresAt === 'number'
        ? new Date(order.reservationExpiresAt).toISOString()
        : order.reservationExpiresAt ?? null,
    items: (rawItems ?? []).map(mapBackendOrderItem),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function mapBackendPaymentAttempt(attempt: any): PaymentAttempt {
  const rawStatus = String(attempt.status ?? '').toUpperCase();
  const attemptStatus =
    rawStatus === 'PAID' || rawStatus === 'SUCCESS'
      ? PaymentAttemptStatus.Success
      : rawStatus === 'FAILED'
        ? PaymentAttemptStatus.Failed
        : rawStatus === 'PENDING_GATEWAY' || rawStatus === 'PENDING'
          ? PaymentAttemptStatus.Pending
          : rawStatus === 'CANCELLED'
            ? PaymentAttemptStatus.Cancelled
            : rawStatus === 'EXPIRED' || rawStatus === 'TIMEOUT'
              ? PaymentAttemptStatus.Timeout
              : PaymentAttemptStatus.Initiated;
  return {
    id: attempt.id,
    orderId: attempt.orderId,
    provider: fromBackendPaymentMethod(attempt.method ?? attempt.provider),
    attemptStatus,
    amountPoisha: Number(attempt.amountPoisha ?? 0),
    gatewayPaymentId: attempt.gatewayPaymentId ?? attempt.gatewayPaymentID ?? null,
    trxId: attempt.trxId ?? null,
    failureReason: attempt.failureReason ?? null,
    createdAt: attempt.createdAt ?? new Date().toISOString(),
    updatedAt: attempt.updatedAt ?? attempt.createdAt ?? new Date().toISOString(),
  };
}

function mapBackendProduct(p: any, _categoryMap?: Map<string, Category>): Product {
  const rawVariants = Array.isArray(p.variants) ? p.variants : [];
  const sizes = [
    ...new Set<string>(
      rawVariants
        .map((v: any) => (typeof v?.size === 'string' ? v.size : ''))
        .filter((size: string) => size.length > 0),
    ),
  ];
  return {
    id: p.id,
    categoryId: p.categoryId,
    slug: p.slug,
    nameEn: p.nameEn,
    nameBn: p.nameBn,
    brand: p.brand ?? 'Alpona',
    fabric: p.fabric ?? 'Cotton',
    descriptionEn: p.descriptionEn ?? '',
    descriptionBn: p.descriptionBn ?? '',
    basePricePoisha: Number(p.basePricePoisha ?? 0),
    discountPricePoisha:
      typeof p.salePricePoisha === 'number'
        ? p.salePricePoisha
        : typeof p.discountPricePoisha === 'number'
          ? p.discountPricePoisha
          : null,
    rating: typeof p.rating === 'number' ? p.rating : 4.5,
    tags: Array.isArray(p.tags) ? p.tags : [],
    ...(sizes.length > 0 ? { sizes } : {}),
    isPublished: p.isActive ?? p.isPublished ?? true,
    createdAt: p.createdAt,
  };
}

function mapBackendVariant(v: any): Variant {
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    colorName: v.color ?? v.colorName ?? '',
    colorHex: v.colorHex ?? '#000000',
    size: v.size,
    priceOverridePoisha:
      typeof v.salePricePoisha === 'number'
        ? v.salePricePoisha
        : typeof v.priceOverridePoisha === 'number'
          ? v.priceOverridePoisha
          : null,
    costPoisha: typeof v.costPoisha === 'number' ? v.costPoisha : 0,
  };
}

function mapBackendInventory(i: any): InventoryItem {
  return {
    variantId: i.variantId,
    outletId: i.outletId,
    onHand: Number(i.onHand ?? 0),
    reserved: Number(i.reserved ?? 0),
    reorderLevel: Number(i.reorderLevel ?? 3),
    updatedAt: i.updatedAt,
  };
}

function mapBackendImages(productId: string, images: unknown, colorNames?: string[]): ProductImage[] {
  const list = Array.isArray(images) ? images : [];
  const colors = (colorNames ?? []).filter((c, idx, arr) => c && arr.indexOf(c) === idx);
  const result: ProductImage[] = [];
  let sortOrder = 0;
  for (const entry of list) {
    const url = typeof entry === 'string' ? entry : (entry as any)?.url ?? '';
    if (!url) continue;
    if (colors.length > 0) {
      for (const colorName of colors) {
        result.push({
          id: `img-${productId}-${sortOrder}`,
          productId,
          colorName,
          colorHex: (entry as any)?.colorHex ?? '#000000',
          url,
          altText: (entry as any)?.altText ?? '',
          sortOrder: sortOrder++,
        });
      }
    } else {
      result.push({
        id: `img-${productId}-${sortOrder}`,
        productId,
        colorName: (entry as any)?.colorName ?? 'Default',
        colorHex: (entry as any)?.colorHex ?? '#000000',
        url,
        altText: (entry as any)?.altText ?? '',
        sortOrder: sortOrder++,
      });
    }
  }
  return result;
}

function mapInventoryFromRaw(variants: Variant[], rawInventory: unknown): InventoryItem[] {
  if (Array.isArray(rawInventory) && rawInventory.length > 0) {
    return rawInventory.map(mapBackendInventory);
  }
  // No per-outlet records were supplied (e.g. list endpoints). Do not invent an outlet.
  void variants;
  return [];
}

function mapBackendCategory(c: any): Category {
  return {
    id: c.id,
    parentId: c.parentId ?? null,
    slug: c.slug,
    nameEn: c.nameEn,
    nameBn: c.nameBn,
    sortOrder: c.sortOrder ?? 0,
  };
}

function mapBackendUser(u: any): User {
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? '',
    name: u.name,
    role: u.role as Role,
    outletIds: Array.isArray(u.outletIds) ? u.outletIds : [],
    isActive: u.isActive ?? true,
    createdAt: u.createdAt ?? new Date().toISOString(),
  };
}

function buildAuthContext(accessToken: string, user: User): AuthContext {
  return {
    user,
    token: accessToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

function mapBackendOutlet(o: any): Outlet {
  const code = o.code ?? o.id;
  return {
    id: o.id,
    code,
    invoicePrefix: o.invoicePrefix ?? code,
    nameEn: o.nameEn,
    nameBn: o.nameBn ?? o.nameEn,
    division: o.division ?? o.city ?? 'Dhaka',
    district: o.district ?? o.city ?? '',
    address: o.address ?? '',
    phone: o.phone ?? '',
    hours: o.hours ?? '',
    isActive: o.isActive ?? true,
  };
}

function mapBackendZone(z: any): DeliveryZone {
  const threshold = Number(z.freeThresholdPoisha ?? z.freeAbovePoisha ?? 0);
  return {
    id: z.id,
    code: z.code ?? String(z.id).replace(/^zone-/, '').toUpperCase(),
    nameEn: z.nameEn,
    nameBn: z.nameBn ?? z.nameEn,
    feePoisha: Number(z.feePoisha ?? 0),
    freeAbovePoisha: threshold > 0 ? threshold : null,
  };
}

function mapBackendPlatformSettings(raw: any): PlatformSettings {
  const s = raw ?? {};
  const vatRatePercent =
    typeof s.vatRatePercent === 'number'
      ? s.vatRatePercent
      : Number(s.vatRateBps ?? 750) / 100;
  return {
    vatRatePercent,
    maxQtyPerVariantPerOrder: Number(s.maxQtyPerVariantPerOrder ?? 5),
    codFailBlockThreshold: Number(s.codFailBlockThreshold ?? 3),
    reservationTtlMinutes: Number(s.reservationTtlMinutes ?? s.reservationMinutes ?? 15),
    mockLatencyMsMin: Number(s.mockLatencyMsMin ?? 250),
    mockLatencyMsMax: Number(s.mockLatencyMsMax ?? 700),
    failureInjectionRate: Number(s.failureInjectionRate ?? 0),
  };
}

function mapBackendCoupon(c: any): Coupon {
  return {
    id: c.id,
    code: c.code,
    discountType: String(c.discountType ?? 'PERCENT').toUpperCase() === 'PERCENT'
      ? 'percent'
      : 'fixed_poisha',
    discountValue: Number(c.discountValue ?? c.value ?? 0),
    minCartPoisha: Number(c.minCartPoisha ?? c.minOrderPoisha ?? 0),
    categoryId: c.categoryId ?? null,
    maxUses: c.maxUses ?? null,
    usedCount: Number(c.usedCount ?? 0),
    expiresAt: c.expiresAt ?? new Date(Date.now() + 365 * 864e5).toISOString(),
    isActive: Boolean(c.isActive),
  };
}

function mapBackendCampaign(c: any): Campaign {
  return {
    id: c.id,
    nameEn: c.nameEn ?? c.name_en ?? '',
    nameBn: c.nameBn ?? c.name_bn ?? '',
    descriptionEn: c.descriptionEn ?? c.description_en ?? null,
    descriptionBn: c.descriptionBn ?? c.description_bn ?? null,
    imageUrl: c.imageUrl ?? c.image_url ?? '',
    ctaText: c.ctaText ?? c.cta_text ?? 'Shop Now',
    ctaUrl: c.ctaUrl ?? c.cta_url ?? '/',
    startDate: c.startDate ?? c.start_date ?? new Date().toISOString(),
    endDate: c.endDate ?? c.end_date ?? new Date().toISOString(),
    displayPriority: Number(c.displayPriority ?? c.display_priority ?? 0),
    displayFrequency: c.displayFrequency ?? c.display_frequency ?? 'every_visit',
    autoplayEnabled: Boolean(c.autoplayEnabled ?? c.autoplay_enabled ?? true),
    autoplayInterval: Number(c.autoplayInterval ?? c.autoplay_interval ?? 5000),
    status: c.status ?? 'draft',
    createdAt: c.createdAt ?? c.created_at ?? new Date().toISOString(),
    updatedAt: c.updatedAt ?? c.updated_at ?? new Date().toISOString(),
  };
}

function mapBackendAddress(a: any): CustomerAddress {
  return {
    id: a.id,
    customerId: a.customerId ?? '',
    label: a.label ?? 'Home',
    division: a.division ?? '',
    district: a.district ?? '',
    upazila: a.upazila ?? '',
    streetLine: a.streetLine ?? a.streetAddress ?? '',
    isDefault: Boolean(a.isDefault),
  };
}

function mapBackendCustomer(c: any): Customer {
  return {
    id: c.id,
    userId: c.userId ?? null,
    name: c.name,
    phone: c.phone,
    email: c.email ?? null,
    tags: Array.isArray(c.tags) ? c.tags : [],
    notes: c.notes ?? '',
    codFailedCount: Number(c.codFailedCount ?? c.codRiskScore ?? 0),
    isBlocked: Boolean(c.isBlocked),
    blockReason: c.blockReason ?? null,
    lifetimeValuePoisha: Number(c.lifetimeValuePoisha ?? c.totalSpentPoisha ?? 0),
    createdAt: c.createdAt,
  };
}

const MOVEMENT_REASON_MAP: Record<string, StockMovementReason> = {
  ORDER_DEDUCT: 'sale',
  ORDER_RESTOCK: 'cancel_restock',
  ADJUSTMENT: 'correction',
  TRANSFER_OUT: 'transfer_out',
  TRANSFER_IN: 'transfer_in',
  RETURN: 'return',
  DAMAGE: 'damage',
  STOCK_IN: 'stock_in',
};

const FRONTEND_MOVEMENT_REASONS: ReadonlyArray<StockMovementReason> = [
  'sale',
  'return',
  'cancel_restock',
  'damage',
  'correction',
  'transfer_out',
  'transfer_in',
  'stock_in',
];

function mapBackendMovement(m: any): StockMovement {
  const rawReason = String(m.reason ?? '');
  const delta = Number(m.delta ?? 0);
  const mappedReason =
    MOVEMENT_REASON_MAP[rawReason.toUpperCase()] ??
    (FRONTEND_MOVEMENT_REASONS.includes(rawReason as StockMovementReason)
      ? (rawReason as StockMovementReason)
      : 'correction');
  const referenceId = m.referenceId ?? '';
  const referenceType: StockMovement['referenceType'] =
    m.referenceType === 'order' ||
    m.referenceType === 'transfer' ||
    m.referenceType === 'adjustment' ||
    m.referenceType === 'purchase'
      ? m.referenceType
      : String(referenceId).startsWith('trf')
        ? 'transfer'
        : 'order';
  return {
    id: m.id,
    variantId: m.variantId,
    outletId: m.outletId,
    beforeOnHand: Number(m.beforeOnHand ?? m.before ?? 0),
    delta,
    afterOnHand: Number(m.afterOnHand ?? m.after ?? delta),
    reason: mappedReason,
    referenceType,
    referenceId,
    actorId: m.actorId ?? null,
    createdAt: m.createdAt,
  };
}

function mapBackendTransfer(t: any): StockTransfer {
  const rawItems = Array.isArray(t.items) && t.items.length > 0 ? t.items : null;
  const items = rawItems
    ? rawItems.map((i: any) => ({
        variantId: i.variantId ?? i.sku ?? '',
        qty: Number(i.qty ?? i.quantity ?? 0),
      }))
    : [{ variantId: t.variantId ?? t.sku ?? '', qty: Number(t.quantity ?? t.qty ?? 0) }];
  return {
    id: t.id,
    transferNumber: t.transferNumber ?? `TRF-${String(t.id).slice(-6).toUpperCase()}`,
    fromOutletId: t.fromOutletId,
    toOutletId: t.toOutletId,
    status: fromBackendTransferStatus(t.status),
    items,
    notes: t.notes ?? '',
    requestedBy: t.requestedBy ?? '',
    approvedBy: t.approvedBy ?? null,
    receivedBy: t.receivedBy ?? null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function mapBackendShipment(raw: any): Shipment {
  const partner = String(raw.courierPartner ?? '').toLowerCase();
  const courierPartner = (Object.values(CourierPartner) as string[]).includes(partner)
    ? (partner as CourierPartner)
    : CourierPartner.SelfPickup;
  return {
    id: raw.id ?? `shp-${raw.orderId}`,
    orderId: raw.orderId,
    courierPartner,
    consignmentId: raw.consignmentId ?? raw.courierTrackingId ?? null,
    trackingStatus: raw.trackingStatus ?? 'dispatched',
    codAmountPoisha: Number(raw.codAmountPoisha ?? 0),
    codReconciled: Boolean(raw.codReconciled),
    createdAt: raw.createdAt ?? raw.updatedAt ?? new Date().toISOString(),
  };
}

function mapOrderToShipment(order: any): Shipment {
  const partner = String(order.courierPartner ?? '').toLowerCase();
  const courierPartner = (Object.values(CourierPartner) as string[]).includes(partner)
    ? (partner as CourierPartner)
    : CourierPartner.SelfPickup;
  return {
    id: `shp-${order.id}`,
    orderId: order.id,
    courierPartner,
    consignmentId: order.courierTrackingId ?? null,
    trackingStatus: order.codReconciled
      ? 'reconciled'
      : String(order.status ?? 'DISPATCHED').toLowerCase(),
    codAmountPoisha:
      String(order.paymentMethod ?? '').toUpperCase() === 'COD'
        ? Number(order.grandTotalPoisha ?? 0)
        : 0,
    codReconciled: Boolean(order.codReconciled),
    createdAt: order.updatedAt ?? order.createdAt ?? new Date().toISOString(),
  };
}

function mapBackendInvoice(raw: any, order?: Order): Invoice {
  const rawOrder = raw.order ?? null;
  const orderId: string = raw.orderId ?? rawOrder?.id ?? order?.id ?? '';
  const base = rawOrder ? mapBackendOrder(rawOrder, raw.items) : order;
  return {
    id: raw.id ?? `inv-${orderId}`,
    invoiceNumber: raw.invoiceNumber ?? `INV-${base?.orderNumber ?? orderId}`,
    orderId,
    outletId: raw.outletId ?? base?.outletId ?? raw.outlet?.id ?? '',
    issuedAt: raw.issuedAt ?? base?.createdAt ?? new Date().toISOString(),
    subtotalPoisha: Number(raw.subtotalPoisha ?? base?.subtotalPoisha ?? 0),
    discountPoisha: Number(raw.discountPoisha ?? base?.discountPoisha ?? 0),
    vatPoisha: Number(raw.vatPoisha ?? base?.vatPoisha ?? 0),
    deliveryFeePoisha: Number(raw.deliveryFeePoisha ?? base?.deliveryFeePoisha ?? 0),
    grandTotalPoisha: Number(raw.grandTotalPoisha ?? base?.grandTotalPoisha ?? 0),
  };
}

function mapBackendRefund(raw: any): Refund {
  return {
    id: raw.id ?? '',
    creditNoteNumber: raw.creditNoteNumber ?? raw.creditNote ?? '',
    orderId: raw.orderId ?? '',
    amountPoisha: Number(raw.amountPoisha ?? 0),
    reason: raw.reason ?? '',
    restockOutletId: raw.restockOutletId ?? null,
    issuedBy: raw.issuedBy ?? '',
    createdAt: raw.createdAt ?? new Date().toISOString(),
  };
}

function mapBackendAuditLog(a: any): AuditLog {
  let afterSummary: string | null = a.afterSummary ?? null;
  if (!afterSummary && a.details) {
    try {
      afterSummary = JSON.stringify(a.details);
    } catch {
      afterSummary = String(a.details);
    }
  }
  return {
    id: a.id,
    actorId: a.actorId ?? null,
    actorRole: (a.actorRole ?? Role.Customer) as Role,
    outletId: a.outletId ?? null,
    action: a.action,
    entityType: a.entityType ?? a.resource ?? '',
    entityId: a.entityId ?? a.resourceId ?? '',
    beforeSummary: a.beforeSummary ?? null,
    afterSummary,
    createdAt: a.createdAt,
  };
}

function mapBundle(raw: any): OrderTrackingBundle {
  const rawOrder = raw.order ?? raw;
  const order = mapBackendOrder(rawOrder, raw.items ?? rawOrder.items);
  const rawAttempts = raw.attempts ?? raw.payments ?? (raw.paymentAttempt ? [raw.paymentAttempt] : []);
  const outletRaw = raw.outlet ?? null;
  const outlet: Outlet = outletRaw
    ? mapBackendOutlet(outletRaw)
    : {
        id: order.outletId,
        code: order.outletId,
        invoicePrefix: order.outletId,
        nameEn: order.outletId,
        nameBn: order.outletId,
        division: '',
        district: '',
        address: '',
        phone: '',
        hours: '',
        isActive: true,
      };
  const shipment = raw.shipment
    ? raw.shipment.orderNumber
      ? mapOrderToShipment(raw.shipment)
      : mapBackendShipment(raw.shipment)
    : rawOrder.courierPartner
      ? mapOrderToShipment(rawOrder)
      : null;
  return {
    order,
    outlet,
    attempts: (rawAttempts ?? []).map(mapBackendPaymentAttempt),
    invoice: raw.invoice ? mapBackendInvoice(raw.invoice, order) : null,
    shipment,
  };
}

/* ================================================================================ */

export class HttpAuthRepository implements AuthRepository {
  async login(email: string, password: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ emailOrPhone: email, password }),
    });
    const auth = buildAuthContext(result.accessToken, mapBackendUser(result.user));
    mockDbStore.saveSession(auth);
    return auth;
  }

  getGoogleLoginUrl(): string | null {
    return `${API_BASE}/auth/google/start`;
  }

  async loginWithGoogleCode(code: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: any }>(
      '/auth/google/exchange',
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      },
    );
    const auth = buildAuthContext(result.accessToken, mapBackendUser(result.user));
    mockDbStore.saveSession(auth);
    return auth;
  }

  getFacebookLoginUrl(): string | null {
    return `${API_BASE}/auth/facebook/start`;
  }

  async loginWithFacebookCode(code: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: any }>(
      '/auth/facebook/exchange',
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      },
    );
    const auth = buildAuthContext(result.accessToken, mapBackendUser(result.user));
    mockDbStore.saveSession(auth);
    return auth;
  }

  async register(name: string, email: string, password: string, phone?: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: unknown }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, phone }),
    });
    const auth = buildAuthContext(result.accessToken, result.user as any);
    mockDbStore.saveSession(auth);
    return auth;
  }

  async sendOtp(phone: string): Promise<OtpSendResult> {
    return requestJson<OtpSendResult>('/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async verifyOtp(phone: string, code: string): Promise<AuthContext> {
    const result = await requestJson<{ accessToken: string; user: any }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
    const auth = buildAuthContext(result.accessToken, mapBackendUser(result.user));
    mockDbStore.saveSession(auth);
    return auth;
  }

  async getSession(): Promise<AuthContext | null> {
    const stored = mockDbStore.loadSession();
    if (!stored) return null;
    try {
      const me = await requestJson<any>('/auth/me');
      const auth: AuthContext = {
        ...stored,
        user: mapBackendUser(me),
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
    const stockByProduct: Record<string, ProductStockInfo> = {};
    for (const p of raw.data) {
      const available = (p.variants ?? []).reduce(
        (s: number, v: any) => s + Math.max(0, Number(v.availableStock ?? 0)),
        0,
      );
      stockByProduct[p.id] = {
        available,
        status:
          available <= 0
            ? 'out_of_stock'
            : available <= LOW_STOCK_THRESHOLD
              ? 'low_stock'
              : 'in_stock',
      };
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
      const variants: Variant[] = (raw.variants ?? rawProduct.variants ?? []).map(
        mapBackendVariant,
      );
      const colorNames = variants.map((v) => v.colorName);
      return {
        product,
        category,
        images: mapBackendImages(product.id, rawProduct.images ?? raw.images, colorNames),
        variants,
        inventory: mapInventoryFromRaw(variants, raw.inventory),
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
    const mapped = data.map(mapBackendCategory);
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
      const variants: Variant[] = (r.variants ?? []).map(mapBackendVariant);
      const colorNames = variants.map((v) => v.colorName);
      return {
        product,
        category,
        images: mapBackendImages(product.id, r.images, colorNames),
        variants,
        inventory: mapInventoryFromRaw(variants, r.inventory),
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
    const cats = (raw.categories ?? []).map(mapBackendCategory);
    const catMap = new Map(cats.map((c) => [c.id, c]));
    const products = (raw.products ?? []).map((p: any) => mapBackendProduct(p, catMap));
    const variants = (raw.variants ?? []).map(mapBackendVariant);
    return { products, variants };
  }

  async create(auth: AuthContext, input: Omit<Product, 'id' | 'createdAt'>): Promise<Product> {
    const raw = await requestJson<any>('/products', {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        salePricePoisha: input.discountPricePoisha ?? undefined,
        isActive: input.isPublished,
      }),
    });
    return mapBackendProduct(raw);
  }

  async createWithVariants(
    auth: AuthContext,
    input: ProductCreateWithVariantsInput,
  ): Promise<ProductDetailAggregate> {
    const [raw, categories] = await Promise.all([
      requestJson<any>('/products/with-variants', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
      this.listCategories(),
    ]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    if (raw?.product) {
      const product = mapBackendProduct(raw.product, categoryMap);
      const variants: Variant[] = (raw.variants ?? []).map(mapBackendVariant);
      const category =
        (raw.category ? mapBackendCategory(raw.category) : categoryMap.get(product.categoryId)) ?? {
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
        images: mapBackendImages(product.id, raw.product.images ?? raw.images, variants.map((v) => v.colorName)),
        variants,
        inventory: mapInventoryFromRaw(variants, raw.inventory),
      };
    }
    const product = mapBackendProduct(raw, categoryMap);
    const variants: Variant[] = (raw?.variants ?? []).map(mapBackendVariant);
    const category = categoryMap.get(product.categoryId) ?? {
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
      images: mapBackendImages(product.id, raw?.images ?? [], variants.map((v) => v.colorName)),
      variants,
      inventory: mapInventoryFromRaw(variants, raw?.inventory),
    };
  }

  async update(auth: AuthContext, id: string, patch: Partial<Product>): Promise<Product> {
    const { discountPricePoisha, isPublished, ...rest } = patch;
    const body: Record<string, unknown> = { ...rest };
    if (discountPricePoisha !== undefined) body.salePricePoisha = discountPricePoisha ?? undefined;
    if (isPublished !== undefined) body.isActive = isPublished;
    const raw = await requestJson<any>(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return mapBackendProduct(raw);
  }
}

export class HttpOrderRepository implements OrderRepository {
  async list(auth: AuthContext, filters?: OrderFilterParams): Promise<Order[]> {
    const raw = await requestJson<any[]>(`/orders${buildOrderListQuery(filters)}`);
    return (raw ?? []).map((o) => mapBackendOrder(o));
  }

  async getById(auth: AuthContext, orderId: string): Promise<Order | null> {
    try {
      const raw = await requestJson<any>(`/orders/${orderId}`);
      return raw ? mapBackendOrder(raw) : null;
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
    _staffAuth?: AuthContext,
  ): Promise<{ order: Order; initialAttempt: PaymentAttempt | null }> {
    const backendBody = {
      outletId: input.outletId,
      items: input.items.map((i) => ({ sku: i.variantSku, quantity: i.qty })),
      paymentMethod: toBackendPaymentMethod(input.paymentMethod),
      couponCode: input.couponCode ?? undefined,
      // `zone-pickup` is a frontend-only synthetic zone; the backend applies no
      // delivery fee when no zone is supplied.
      deliveryZoneId:
        input.deliveryZoneId && input.deliveryZoneId !== 'zone-pickup'
          ? input.deliveryZoneId
          : undefined,
      channel:
        input.channel === OrderChannel.Pos
          ? 'POS'
          : input.channel === OrderChannel.Web
            ? 'WEB'
            : 'SOCIAL',
      deliveryMethod: input.deliveryMethod,
      deliveryNotes: input.deliveryNotes || undefined,
      utmSource: input.utmSource ?? undefined,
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
      attempt?: any | null;
    }>('/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify(backendBody),
    });
    const attempt = result.paymentAttempt ?? result.attempt ?? null;
    return {
      order: mapBackendOrder(result.order, result.items ?? result.order?.items),
      initialAttempt: attempt ? mapBackendPaymentAttempt(attempt) : null,
    };
  }

  async createStaffOrder(auth: AuthContext, input: StaffQuickOrderInput): Promise<OrderTrackingBundle> {
    const raw = await requestJson<any>('/orders/staff', {
      method: 'POST',
      headers: { 'Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify({
        outletId: input.outletId,
        channel: input.channel === OrderChannel.Pos ? 'POS' : 'SOCIAL',
        customerName: input.shippingAddress.recipientName,
        customerPhone: input.shippingAddress.phone,
        items: input.items.map((i) => ({ sku: i.variantSku, quantity: i.qty })),
        discountPercent: input.staffDiscountPercent,
        paymentMethod: toBackendPaymentMethod(input.paymentMethod),
        deliveryMethod: input.deliveryMethod,
        deliveryZoneId:
          input.deliveryZoneId && input.deliveryZoneId !== 'zone-pickup'
            ? input.deliveryZoneId
            : undefined,
        deliveryNotes: input.deliveryNotes || undefined,
        utmSource: input.utmSource ?? undefined,
        shippingAddress: {
          name: input.shippingAddress.recipientName,
          phone: input.shippingAddress.phone,
          division: input.shippingAddress.division,
          district: input.shippingAddress.district,
          upazila: input.shippingAddress.upazila,
          streetAddress: input.shippingAddress.streetLine,
        },
      }),
    });
    return mapBundle(raw);
  }

  async collectCodPayment(auth: AuthContext, orderId: string): Promise<Order> {
    const existing = await this.getById(auth, orderId);
    const raw = await requestJson<any>(`/orders/${orderId}/collect-cod`, {
      method: 'POST',
      body: JSON.stringify({ amountPoisha: existing?.grandTotalPoisha }),
    });
    return raw?.order ? mapBackendOrder(raw.order, raw.items) : mapBackendOrder(raw);
  }

  async transitionStatus(
    auth: AuthContext,
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
  ): Promise<Order> {
    const raw = await requestJson<any>(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: toBackendOrderStatus(nextStatus) }),
    });
    return raw?.order ? mapBackendOrder(raw.order, raw.items) : mapBackendOrder(raw);
  }

  async verifyPayment(
    orderId: string,
    attemptId: string,
    outcome?: SimulatedGatewayOutcome,
  ): Promise<{ order: Order; attempt: PaymentAttempt }> {
    const result = await requestJson<any>('/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        orderId,
        paymentAttemptId: attemptId,
        trxId: `TRX-${Date.now()}`,
        outcome,
      }),
    });
    const attemptRaw = result.attempt ?? result.paymentAttempt ?? {
      id: attemptId,
      orderId,
      status: result.status,
      trxId: result.trxId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const attempt = mapBackendPaymentAttempt(attemptRaw);
    if (!result.order) {
      throw new Error('Payment verification response did not include the order');
    }
    let order = mapBackendOrder(result.order, result.items ?? result.order.items);
    if (attempt.attemptStatus === PaymentAttemptStatus.Failed && order.paymentStatus !== OrderPaymentStatus.Paid) {
      order = { ...order, paymentStatus: OrderPaymentStatus.PaymentFailed };
    }
    return { order, attempt };
  }

  async retryPayment(
    orderId: string,
    nextPaymentMethod?: PaymentProviderCode,
  ): Promise<{ order: Order; attempt: PaymentAttempt | null }> {
    const result = await requestJson<any>('/payments/retry', {
      method: 'POST',
      body: JSON.stringify({
        orderId,
        paymentMethod: nextPaymentMethod ? toBackendPaymentMethod(nextPaymentMethod) : undefined,
      }),
    });
    if (result?.order) {
      const attemptRaw = result.attempt ?? result.paymentAttempt ?? null;
      return {
        order: mapBackendOrder(result.order, result.items ?? result.order.items),
        attempt: attemptRaw ? mapBackendPaymentAttempt(attemptRaw) : null,
      };
    }
    // Legacy response: the attempt itself.
    const order = await this.getById({} as AuthContext, orderId);
    if (!order) throw new Error('Order not found after retrying payment');
    return { order, attempt: result?.id ? mapBackendPaymentAttempt(result) : null };
  }

  async getPaymentResult(token: string): Promise<Order | null> {
    try {
      const raw = await requestJson<any>(
        `/orders/payment-result?token=${encodeURIComponent(token)}`,
      );
      return raw?.id ? mapBackendOrder(raw, raw.items) : null;
    } catch {
      return null;
    }
  }

  async trackByOrderNumber(orderNumber: string, phone: string): Promise<OrderTrackingBundle | null> {
    const qs = new URLSearchParams({ orderNumber, phone });
    try {
      const raw = await requestJson<any>(`/orders/track?${qs.toString()}`);
      return raw ? mapBundle(raw) : null;
    } catch {
      return null;
    }
  }

  async cancelCustomerOrder(
    orderNumber: string,
    phone: string,
    reason?: string,
  ): Promise<OrderTrackingBundle> {
    const raw = await requestJson<any>('/orders/track/cancel', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, phone, reason }),
    });
    return mapBundle(raw);
  }

  async issueRefund(
    auth: AuthContext,
    orderId: string,
    amountPoisha: Poisha,
    reason: string,
    restock = true,
  ): Promise<Refund> {
    const raw = await requestJson<any>(`/orders/${orderId}/refund`, {
      method: 'POST',
      body: JSON.stringify({ amountPoisha, reason, restock }),
    });
    return mapBackendRefund(raw?.refund ?? raw);
  }

  async listShipments(auth: AuthContext, outletId?: string): Promise<Shipment[]> {
    const raw = await requestJson<any[]>(`/shipments${buildOutletScopeQuery(outletId)}`);
    return (raw ?? []).map((r) => (r.orderNumber ? mapOrderToShipment(r) : mapBackendShipment(r)));
  }

  async bookCourier(
    auth: AuthContext,
    orderId: string,
    courierPartner: CourierPartner,
  ): Promise<Shipment> {
    const raw = await requestJson<any>(`/orders/${orderId}/courier`, {
      method: 'POST',
      body: JSON.stringify({ partner: courierPartner, courierPartner }),
    });
    const payload = raw?.shipment ?? raw;
    return payload?.orderNumber ? mapOrderToShipment(payload) : mapBackendShipment(payload);
  }

  async reconcileCourierCod(
    auth: AuthContext,
    orderId: string,
  ): Promise<{ order: Order; shipment: Shipment }> {
    const raw = await requestJson<any>(`/orders/${orderId}/reconcile-cod`, { method: 'POST' });
    const orderRaw = raw?.order ?? raw;
    const order = mapBackendOrder(orderRaw, raw?.items ?? orderRaw.items);
    const shipmentRaw = raw?.shipment ?? orderRaw;
    return {
      order,
      shipment: shipmentRaw?.orderNumber ? mapOrderToShipment(shipmentRaw) : mapBackendShipment(shipmentRaw),
    };
  }

  async getInvoice(auth: AuthContext, orderId: string): Promise<Invoice | null> {
    try {
      const raw = await requestJson<any>(`/invoices/${orderId}`);
      return raw ? mapBackendInvoice(raw) : null;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('API 404:')) return null;
      throw err;
    }
  }
}

export class HttpInventoryRepository implements InventoryRepository {
  async listByOutlet(auth: AuthContext, outletId?: string): Promise<InventoryItem[]> {
    const raw = await requestJson<any[]>(`/inventory${buildOutletScopeQuery(outletId)}`);
    return (raw ?? []).map(mapBackendInventory);
  }

  async listMovements(auth: AuthContext, outletId?: string): Promise<StockMovement[]> {
    const raw = await requestJson<any[]>(`/inventory/movements${buildOutletScopeQuery(outletId)}`);
    return (raw ?? []).map(mapBackendMovement);
  }

  async adjust(auth: AuthContext, input: StockAdjustmentInput): Promise<InventoryItem> {
    const raw = await requestJson<any>('/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify({
        outletId: input.outletId,
        variantId: input.variantId,
        delta: input.delta,
        reason: input.reason,
        note: input.note,
      }),
    });
    return mapBackendInventory(raw);
  }

  async listTransfers(auth: AuthContext, outletId?: string): Promise<StockTransfer[]> {
    const raw = await requestJson<any[]>(`/inventory/transfers${buildOutletScopeQuery(outletId)}`);
    return (raw ?? []).map(mapBackendTransfer);
  }

  async requestTransfer(auth: AuthContext, input: StockTransferCreateInput): Promise<StockTransfer> {
    const raw = await requestJson<any>('/inventory/transfers', {
      method: 'POST',
      body: JSON.stringify({
        fromOutletId: input.fromOutletId,
        toOutletId: input.toOutletId,
        notes: input.notes,
        items: input.items.map((i) => ({ variantId: i.variantId, qty: i.qty })),
      }),
    });
    return mapBackendTransfer(raw);
  }

  async transitionTransfer(
    auth: AuthContext,
    transferId: string,
    nextStatus: StockTransferStatus,
  ): Promise<StockTransfer> {
    const raw = await requestJson<any>(`/inventory/transfers/${transferId}/transition`, {
      method: 'PATCH',
      body: JSON.stringify({ status: TO_BACKEND_TRANSFER_STATUS[nextStatus] }),
    });
    return mapBackendTransfer(raw);
  }
}

export class HttpCustomerRepository implements CustomerRepository {
  async list(auth: AuthContext, query?: string): Promise<Customer[]> {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const raw = await requestJson<any[]>(`/customers${qs}`);
    return (raw ?? []).map(mapBackendCustomer);
  }

  async findByPhone(auth: AuthContext, phone: string): Promise<Customer | null> {
    try {
      const raw = await requestJson<any>(`/customers/by-phone/${encodeURIComponent(phone)}`);
      return raw ? mapBackendCustomer(raw) : null;
    } catch {
      return null;
    }
  }

  async updateProfile(
    auth: AuthContext,
    customerId: string,
    patch: CustomerProfileUpdateInput,
  ): Promise<Customer> {
    const raw = await requestJson<any>(`/customers/${customerId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapBackendCustomer(raw);
  }

  async setBlocked(
    auth: AuthContext,
    customerId: string,
    isBlocked: boolean,
    reason: string | null,
  ): Promise<Customer> {
    const raw = await requestJson<any>(`/customers/${customerId}/block`, {
      method: 'PATCH',
      body: JSON.stringify({ isBlocked, blockReason: reason, reason }),
    });
    return mapBackendCustomer(raw);
  }

  async listAddresses(auth: AuthContext): Promise<CustomerAddress[]> {
    const raw = await requestJson<any[]>('/addresses');
    return (raw ?? []).map(mapBackendAddress);
  }

  async createAddress(
    auth: AuthContext,
    input: CustomerAddressInput,
  ): Promise<CustomerAddress> {
    const raw = await requestJson<any>('/addresses', {
      method: 'POST',
      body: JSON.stringify({
        label: input.label,
        division: input.division,
        district: input.district,
        upazila: input.upazila,
        streetAddress: input.streetLine,
        phone: input.phone,
        isDefault: input.isDefault ?? false,
      }),
    });
    return mapBackendAddress(raw);
  }

  async deleteAddress(auth: AuthContext, addressId: string): Promise<void> {
    await requestJson(`/addresses/${encodeURIComponent(addressId)}`, {
      method: 'DELETE',
    });
  }

  async getLoyalty(auth: AuthContext): Promise<LoyaltyAccount> {
    const raw = await requestJson<any>('/loyalty/me');
    const entries: LoyaltyEntry[] = (Array.isArray(raw?.entries) ? raw.entries : []).map(
      (row: any) => ({
        id: String(row?.id ?? ''),
        customerId: String(row?.customerId ?? ''),
        points: Number(row?.points ?? 0),
        reason: String(row?.reason ?? ''),
        orderId: row?.orderId ? String(row.orderId) : undefined,
        createdAt: String(row?.createdAt ?? ''),
      }),
    );
    return { points: Number(raw?.points ?? 0), entries };
  }
}

export class HttpSettingsRepository implements SettingsRepository {
  async listOutlets(): Promise<Outlet[]> {
    const cached = getCached<Outlet[]>('outlets');
    if (cached) return cached;
    const raw = await requestJson<any[]>('/outlets');
    return setCached('outlets', (raw ?? []).map(mapBackendOutlet));
  }

  async listDeliveryZones(): Promise<DeliveryZone[]> {
    const cached = getCached<DeliveryZone[]>('deliveryZones');
    if (cached) return cached;
    const raw = await requestJson<any[]>('/delivery-zones');
    return setCached('deliveryZones', (raw ?? []).map(mapBackendZone));
  }

  async getPlatformSettings(): Promise<PlatformSettings> {
    const raw = await requestJson<any>('/settings/public');
    return mapBackendPlatformSettings(raw);
  }

  async updatePlatformSettings(
    auth: AuthContext,
    patch: PlatformSettingsPatchInput,
  ): Promise<PlatformSettings> {
    const raw = await requestJson<any>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapBackendPlatformSettings(raw);
  }

  async createOutlet(auth: AuthContext, input: OutletCreateInput): Promise<Outlet> {
    const raw = await requestJson<any>('/outlets', {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        city: input.district,
      }),
    });
    invalidateApiCache('outlets');
    return mapBackendOutlet(raw);
  }

  async toggleOutletActive(auth: AuthContext, outletId: string, isActive: boolean): Promise<Outlet> {
    const raw = await requestJson<any>(`/outlets/${outletId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    invalidateApiCache('outlets');
    return mapBackendOutlet(raw);
  }

  async updateDeliveryZone(
    auth: AuthContext,
    zoneId: string,
    patch: { feePoisha: Poisha; freeAbovePoisha: Poisha | null },
  ): Promise<DeliveryZone> {
    const raw = await requestJson<any>(`/delivery-zones/${zoneId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        feePoisha: patch.feePoisha,
        freeAbovePoisha: patch.freeAbovePoisha,
        freeThresholdPoisha: patch.freeAbovePoisha ?? 0,
      }),
    });
    invalidateApiCache('deliveryZones');
    return mapBackendZone(raw);
  }

  async listStaff(auth: AuthContext): Promise<User[]> {
    const raw = await requestJson<any[]>('/staff');
    return (raw ?? []).map(mapBackendUser);
  }

  async createStaff(auth: AuthContext, input: StaffUserInput): Promise<User> {
    const raw = await requestJson<any>('/staff', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return mapBackendUser(raw);
  }

  async updateStaff(
    auth: AuthContext,
    userId: string,
    patch: { role?: Role; outletIds?: string[]; isActive?: boolean },
  ): Promise<User> {
    const raw = await requestJson<any>(`/staff/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapBackendUser(raw);
  }

  async listAuditLogs(auth: AuthContext): Promise<AuditLog[]> {
    const raw = await requestJson<any[]>('/audit-logs');
    return (raw ?? []).map(mapBackendAuditLog);
  }

  async listCoupons(auth: AuthContext): Promise<Coupon[]> {
    const raw = await requestJson<any[]>('/coupons/admin');
    return (raw ?? []).map(mapBackendCoupon);
  }

  async createCoupon(auth: AuthContext, input: CouponCreateInput): Promise<Coupon> {
    const raw = await requestJson<any>('/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: input.code,
        discountType: input.discountType === 'percent' ? 'PERCENT' : 'FIXED_POISHA',
        value: input.discountValue,
        minOrderPoisha: input.minCartPoisha,
        expiresAt: input.expiresAt,
      }),
    });
    return mapBackendCoupon(raw);
  }

  async setCouponActive(
    auth: AuthContext,
    couponId: string,
    isActive: boolean,
  ): Promise<Coupon> {
    const raw = await requestJson<any>(`/coupons/${encodeURIComponent(couponId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    return mapBackendCoupon(raw);
  }

  async deleteCoupon(auth: AuthContext, couponId: string): Promise<void> {
    await requestJson(`/coupons/${encodeURIComponent(couponId)}`, { method: 'DELETE' });
  }

  async listCampaignsAdmin(): Promise<Campaign[]> {
    const raw = await requestJson<any[]>('/campaigns/admin');
    return (raw ?? []).map(mapBackendCampaign);
  }

  async getCampaign(campaignId: string): Promise<Campaign> {
    const raw = await requestJson<any>(`/campaigns/${encodeURIComponent(campaignId)}`);
    return mapBackendCampaign(raw);
  }

  async createCampaign(auth: AuthContext, input: CampaignCreateInput): Promise<Campaign> {
    const raw = await requestJson<any>('/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        nameEn: input.nameEn,
        nameBn: input.nameBn ?? input.nameEn,
        descriptionEn: input.descriptionEn ?? '',
        descriptionBn: input.descriptionBn ?? '',
        imageUrl: input.imageUrl,
        ctaText: input.ctaText ?? 'Shop Now',
        ctaUrl: input.ctaUrl ?? '/',
        startDate: input.startDate,
        endDate: input.endDate,
        displayPriority: input.displayPriority ?? 0,
        displayFrequency: input.displayFrequency ?? 'every_visit',
        autoplayEnabled: input.autoplayEnabled ?? true,
        autoplayInterval: input.autoplayInterval ?? 5000,
        status: input.status ?? 'draft',
      }),
    });
    return mapBackendCampaign(raw);
  }

  async updateCampaign(
    auth: AuthContext,
    campaignId: string,
    patch: Partial<CampaignCreateInput>,
  ): Promise<Campaign> {
    const raw = await requestJson<any>(`/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapBackendCampaign(raw);
  }

  async setCampaignStatus(
    auth: AuthContext,
    campaignId: string,
    status: Campaign['status'],
  ): Promise<Campaign> {
    const raw = await requestJson<any>(`/campaigns/${encodeURIComponent(campaignId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return mapBackendCampaign(raw);
  }

  async deleteCampaign(auth: AuthContext, campaignId: string): Promise<void> {
    await requestJson(`/campaigns/${encodeURIComponent(campaignId)}`, { method: 'DELETE' });
  }

  async listActiveStorefrontCampaigns(): Promise<Campaign[]> {
    const raw = await requestJson<any[]>('/storefront/campaigns/active');
    return (raw ?? []).map(mapBackendCampaign);
  }
}

export class HttpCartRepository implements CartRepository {
  async validate(input: CartValidateInput): Promise<CartValidateResult> {
    const raw = await requestJson<Omit<CartValidateResult, 'couponCode'> & { couponCode?: string | null }>(
      '/cart/validate',
      {
        method: 'POST',
        body: JSON.stringify({
          outletId: input.outletId,
          items: input.items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
          couponCode: input.couponCode ?? undefined,
          deliveryZoneId: input.deliveryZoneId ?? undefined,
        }),
      },
    );
    return {
      outletId: raw.outletId ?? input.outletId,
      items: raw.items ?? [],
      subtotalPoisha: raw.subtotalPoisha ?? 0,
      discountPoisha: raw.discountPoisha ?? 0,
      vatPoisha: raw.vatPoisha ?? 0,
      deliveryFeePoisha: raw.deliveryFeePoisha ?? 0,
      grandTotalPoisha: raw.grandTotalPoisha ?? 0,
      couponCode: raw.couponCode ?? null,
    };
  }
}

export class HttpWishlistRepository implements WishlistRepository {
  async list(auth: AuthContext): Promise<WishlistItem[]> {
    const raw = await requestJson<any[]>('/wishlist');
    return (raw ?? []).map((w) => ({ id: w.id, productId: w.productId, createdAt: w.createdAt }));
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

/* -------------------------------------------------------------------------- */
/* Customer contact inbox                                                     */
/* -------------------------------------------------------------------------- */

function toContactStatus(raw: unknown): ContactMessageStatus {
  const value = String(raw ?? '').toUpperCase();
  return (CONTACT_MESSAGE_STATUSES as ReadonlyArray<string>).includes(value)
    ? (value as ContactMessageStatus)
    : 'NEW';
}

function mapBackendContactMessage(raw: any): ContactMessage {
  return {
    id: String(raw?.id ?? ''),
    name: String(raw?.name ?? ''),
    email: String(raw?.email ?? ''),
    phone: raw?.phone ?? null,
    subject: String(raw?.subject ?? ''),
    message: String(raw?.message ?? ''),
    branchId: raw?.branchId ?? null,
    branchNameEn: raw?.branchNameEn ?? null,
    branchNameBn: raw?.branchNameBn ?? null,
    status: toContactStatus(raw?.status),
    assignedTo: raw?.assignedTo ?? null,
    assignedToName: raw?.assignedToName ?? null,
    adminNotes: raw?.adminNotes ?? null,
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw?.updatedAt ?? raw?.createdAt ?? new Date().toISOString()),
  };
}

export class HttpContactRepository implements ContactRepository {
  async submit(input: ContactMessageSubmitInput): Promise<ContactMessageSubmitResult> {
    const raw = await requestJson<any>('/contact-messages', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        email: input.email,
        phone: input.phone,
        subject: input.subject,
        message: input.message,
        ...(input.branchId ? { branchId: input.branchId } : {}),
      }),
    });
    return {
      id: String(raw?.id ?? ''),
      status: toContactStatus(raw?.status),
      subject: String(raw?.subject ?? input.subject),
      createdAt: String(raw?.createdAt ?? new Date().toISOString()),
    };
  }

  private buildAdminQuery(filters: ContactMessageAdminFilters): string {
    const params = new URLSearchParams();
    const set = (key: string, value: unknown) => {
      if (value === undefined || value === null) return;
      const text = String(value).trim();
      if (text.length > 0) params.set(key, text);
    };
    set('status', filters.status && filters.status !== 'ALL' ? filters.status : undefined);
    set('branchId', filters.branchId);
    set('assignedTo', filters.assignedTo);
    set('query', filters.query);
    set('from', filters.from);
    set('to', filters.to);
    set('page', filters.page);
    set('pageSize', filters.pageSize);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async listAdmin(
    _auth: AuthContext,
    filters: ContactMessageAdminFilters = {},
  ): Promise<ContactMessageListResult> {
    const raw = await requestJson<any>(`/contact-messages${this.buildAdminQuery(filters)}`);
    const items = Array.isArray(raw?.items) ? raw.items.map(mapBackendContactMessage) : [];
    const summary = raw?.summary ?? {};
    return {
      items,
      total: Number(raw?.total ?? items.length),
      page: Number(raw?.page ?? filters.page ?? 1),
      pageSize: Number(raw?.pageSize ?? filters.pageSize ?? 20),
      totalPages: Number(raw?.totalPages ?? 0),
      summary: {
        total: Number(summary.total ?? 0),
        new: Number(summary.new ?? 0),
        inProgress: Number(summary.inProgress ?? 0),
        resolved: Number(summary.resolved ?? 0),
        closed: Number(summary.closed ?? 0),
      },
    };
  }

  async getById(_auth: AuthContext, id: string): Promise<ContactMessage> {
    const raw = await requestJson<any>(`/contact-messages/${encodeURIComponent(id)}`);
    return mapBackendContactMessage(raw);
  }

  async updateStatus(
    _auth: AuthContext,
    id: string,
    status: ContactMessageStatus,
  ): Promise<ContactMessage> {
    const raw = await requestJson<any>(
      `/contact-messages/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
    );
    return mapBackendContactMessage(raw);
  }

  async assign(
    _auth: AuthContext,
    id: string,
    assignedTo: string | null,
  ): Promise<ContactMessage> {
    const raw = await requestJson<any>(
      `/contact-messages/${encodeURIComponent(id)}/assign`,
      { method: 'PATCH', body: JSON.stringify({ assignedTo }) },
    );
    return mapBackendContactMessage(raw);
  }

  async updateNotes(
    _auth: AuthContext,
    id: string,
    adminNotes: string,
  ): Promise<ContactMessage> {
    const raw = await requestJson<any>(
      `/contact-messages/${encodeURIComponent(id)}/notes`,
      { method: 'PATCH', body: JSON.stringify({ adminNotes }) },
    );
    return mapBackendContactMessage(raw);
  }

  async listAssignees(_auth: AuthContext): Promise<ContactAssignee[]> {
    const raw = await requestJson<any[]>('/contact-messages/assignees');
    return (raw ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      email: String(row.email ?? ''),
      role: row.role as Role,
      outletIds: Array.isArray(row.outletIds)
        ? (row.outletIds as string[])
        : [],
    }));
  }
}

/* ------------------------------ Social Inbox ------------------------------ */

function mapSocialChannel(value: unknown): SocialChannel {
  return typeof value === 'string' && (SOCIAL_CHANNELS as readonly string[]).includes(value)
    ? (value as SocialChannel)
    : 'MESSENGER';
}

function mapBackendSocialConversation(raw: any): SocialConversation {
  return {
    id: String(raw?.id ?? ''),
    channel: mapSocialChannel(raw?.channel),
    customerName: String(raw?.customerName ?? ''),
    subject: String(raw?.subject ?? ''),
    message: String(raw?.message ?? ''),
    postUrl: typeof raw?.postUrl === 'string' && raw.postUrl ? raw.postUrl : null,
    status: raw?.status === 'IN_PROGRESS' || raw?.status === 'RESOLVED' ? raw.status : 'NEW',
    assignedTo: raw?.assignedTo ? String(raw.assignedTo) : null,
    assignedToName: raw?.assignedToName ? String(raw.assignedToName) : null,
    accountId: raw?.accountId ? String(raw.accountId) : null,
    accountName: raw?.accountName ? String(raw.accountName) : null,
    externalThreadId: raw?.externalThreadId ? String(raw.externalThreadId) : null,
    externalUserId: raw?.externalUserId ? String(raw.externalUserId) : null,
    customerHandle: raw?.customerHandle ? String(raw.customerHandle) : null,
    source: (raw?.source === 'META_WEBHOOK' ? 'META_WEBHOOK' : 'MANUAL') as SocialConversationSource,
    lastMessageAt: raw?.lastMessageAt ? String(raw.lastMessageAt) : null,
    lastMessagePreview: raw?.lastMessagePreview ? String(raw.lastMessagePreview) : null,
    lastReplyAt: raw?.lastReplyAt ? String(raw.lastReplyAt) : null,
    awaitingReply: Boolean(raw?.awaitingReply),
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw?.updatedAt ?? raw?.createdAt ?? new Date().toISOString()),
  };
}

function mapBackendSocialCannedReply(raw: any): SocialCannedReply {
  return {
    id: String(raw?.id ?? ''),
    title: String(raw?.title ?? ''),
    body: String(raw?.body ?? ''),
    createdBy: raw?.createdBy ? String(raw.createdBy) : null,
    createdByName: raw?.createdByName ? String(raw.createdByName) : null,
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw?.updatedAt ?? raw?.createdAt ?? new Date().toISOString()),
  };
}

function mapBackendSocialMessage(raw: any): SocialMessage {
  const status = raw?.status;
  return {
    id: String(raw?.id ?? ''),
    conversationId: String(raw?.conversationId ?? ''),
    direction: raw?.direction === 'OUTBOUND' ? 'OUTBOUND' : 'INBOUND',
    senderName: raw?.senderName ? String(raw.senderName) : null,
    senderExternalId: raw?.senderExternalId ? String(raw.senderExternalId) : null,
    body: String(raw?.body ?? ''),
    attachmentUrl: raw?.attachmentUrl ? String(raw.attachmentUrl) : null,
    externalId: raw?.externalId ? String(raw.externalId) : null,
    providerMessageId: raw?.providerMessageId ? String(raw.providerMessageId) : null,
    status: (status === 'SENT' || status === 'LOGGED' || status === 'FAILED'
      ? status
      : 'RECEIVED') as SocialMessageStatus,
    errorMessage: raw?.errorMessage ? String(raw.errorMessage) : null,
    authorId: raw?.authorId ? String(raw.authorId) : null,
    authorName: raw?.authorName ? String(raw.authorName) : null,
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
  };
}

function mapBackendSocialNote(raw: any): SocialNote {
  return {
    id: String(raw?.id ?? ''),
    conversationId: String(raw?.conversationId ?? ''),
    authorId: String(raw?.authorId ?? ''),
    authorName: raw?.authorName ? String(raw.authorName) : null,
    note: String(raw?.note ?? ''),
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
  };
}

function mapBackendSocialStatus(raw: any): SocialStatus {
  const channels: SocialChannelStatus[] = Array.isArray(raw?.channels)
    ? raw.channels.map((row: any) => ({
        channel: mapSocialChannel(row?.channel),
        label: String(row?.label ?? ''),
        configured: Boolean(row?.configured),
        accountName: row?.accountName ? String(row.accountName) : null,
        missing: Array.isArray(row?.missing) ? row.missing.map(String) : [],
      }))
    : [];
  return {
    metaConfigured: Boolean(raw?.metaConfigured),
    webhookConfigured: Boolean(raw?.webhookConfigured),
    mockMode: Boolean(raw?.mockMode),
    channels,
    webhookMissing: Array.isArray(raw?.webhookMissing) ? raw.webhookMissing.map(String) : [],
  };
}

function mapBackendSocialAccount(raw: any): SocialAccount {
  return {
    id: String(raw?.id ?? ''),
    provider: String(raw?.provider ?? 'META'),
    platform: String(raw?.platform ?? 'FACEBOOK_PAGE'),
    name: String(raw?.name ?? ''),
    externalId: String(raw?.externalId ?? ''),
    username: raw?.username ? String(raw.username) : null,
    status: String(raw?.status ?? 'CONNECTED'),
    tokenSource: String(raw?.tokenSource ?? 'ENV'),
    connectedAt: String(raw?.connectedAt ?? new Date().toISOString()),
    updatedAt: String(raw?.updatedAt ?? new Date().toISOString()),
  };
}

export class HttpSocialInboxRepository implements SocialInboxRepository {
  async getStatus(_auth: AuthContext): Promise<SocialStatus> {
    return mapBackendSocialStatus(await requestJson<any>('/social-inbox/status'));
  }

  async listAccounts(_auth: AuthContext): Promise<SocialAccount[]> {
    const raw = await requestJson<any[]>('/social-inbox/accounts');
    return (raw ?? []).map(mapBackendSocialAccount);
  }

  async syncAccounts(_auth: AuthContext): Promise<{ accounts: SocialAccount[]; status: SocialStatus }> {
    const raw = await requestJson<any>('/social-inbox/accounts/sync', { method: 'POST' });
    return {
      accounts: (Array.isArray(raw?.accounts) ? raw.accounts : []).map(mapBackendSocialAccount),
      status: mapBackendSocialStatus(raw?.status),
    };
  }

  async listConversations(
    _auth: AuthContext,
    filters: SocialConversationFilters = {},
  ): Promise<SocialListResult> {
    const params = new URLSearchParams();
    if (filters.channel) params.set('channel', filters.channel);
    if (filters.status) params.set('status', filters.status);
    if (filters.assignedTo?.trim()) params.set('assignedTo', filters.assignedTo.trim());
    if (filters.query?.trim()) params.set('query', filters.query.trim());
    if (filters.awaitingReply) params.set('awaitingReply', 'true');
    const qs = params.toString();
    const raw = await requestJson<any>(`/social-inbox${qs ? `?${qs}` : ''}`);
    const items = (Array.isArray(raw?.items) ? raw.items : []).map(mapBackendSocialConversation);
    const summary = raw?.summary ?? {};
    return {
      items,
      total: Number(raw?.total ?? items.length),
      summary: {
        total: Number(summary.total ?? 0),
        new: Number(summary.new ?? 0),
        inProgress: Number(summary.inProgress ?? 0),
        resolved: Number(summary.resolved ?? 0),
        unassigned: Number(summary.unassigned ?? 0),
        awaitingReply: Number(summary.awaitingReply ?? 0),
      },
    };
  }

  async getConversation(_auth: AuthContext, id: string): Promise<SocialConversationDetail> {
    const raw = await requestJson<any>(`/social-inbox/${encodeURIComponent(id)}`);
    return {
      conversation: mapBackendSocialConversation(raw?.conversation),
      messages: (Array.isArray(raw?.messages) ? raw.messages : []).map(mapBackendSocialMessage),
      notes: (Array.isArray(raw?.notes) ? raw.notes : []).map(mapBackendSocialNote),
    };
  }

  async createConversation(
    _auth: AuthContext,
    input: SocialCreateConversationInput,
  ): Promise<SocialConversation> {
    const raw = await requestJson<any>('/social-inbox', {
      method: 'POST',
      body: JSON.stringify({
        channel: input.channel,
        customerName: input.customerName,
        subject: input.subject,
        message: input.message,
        ...(input.postUrl?.trim() ? { postUrl: input.postUrl.trim() } : {}),
      }),
    });
    return mapBackendSocialConversation(raw);
  }

  async updateConversation(
    _auth: AuthContext,
    id: string,
    patch: SocialUpdateConversationInput,
  ): Promise<SocialConversation> {
    const raw = await requestJson<any>(`/social-inbox/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapBackendSocialConversation(raw);
  }

  async addNote(_auth: AuthContext, id: string, note: string): Promise<SocialNote> {
    const raw = await requestJson<any>(`/social-inbox/${encodeURIComponent(id)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    return mapBackendSocialNote(raw);
  }

  async reply(
    _auth: AuthContext,
    id: string,
    message: string,
    options: { logOnly?: boolean } = {},
  ): Promise<SocialReplyResult> {
    const raw = await requestJson<any>(`/social-inbox/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({
        message,
        ...(options.logOnly ? { deliveryMode: 'LOG_ONLY' } : {}),
      }),
    });
    return {
      delivery: raw?.delivery === 'meta' ? 'meta' : 'manual',
      message: mapBackendSocialMessage(raw?.message),
      conversation: mapBackendSocialConversation(raw?.conversation),
    };
  }

  async retryMessage(
    _auth: AuthContext,
    conversationId: string,
    messageId: string,
  ): Promise<SocialReplyResult> {
    const raw = await requestJson<any>(
      `/social-inbox/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/retry`,
      { method: 'POST' },
    );
    return {
      delivery: raw?.delivery === 'meta' ? 'meta' : 'manual',
      message: mapBackendSocialMessage(raw?.message),
      conversation: mapBackendSocialConversation(raw?.conversation),
    };
  }

  async listTemplates(_auth: AuthContext): Promise<SocialCannedReply[]> {
    const raw = await requestJson<any[]>('/social-inbox/templates');
    return (Array.isArray(raw) ? raw : []).map(mapBackendSocialCannedReply);
  }

  async createTemplate(
    _auth: AuthContext,
    input: SocialCannedReplyInput,
  ): Promise<SocialCannedReply> {
    const raw = await requestJson<any>('/social-inbox/templates', {
      method: 'POST',
      body: JSON.stringify({ title: input.title, body: input.body }),
    });
    return mapBackendSocialCannedReply(raw);
  }

  async updateTemplate(
    _auth: AuthContext,
    id: string,
    patch: Partial<SocialCannedReplyInput>,
  ): Promise<SocialCannedReply> {
    const raw = await requestJson<any>(
      `/social-inbox/templates/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
    return mapBackendSocialCannedReply(raw);
  }

  async deleteTemplate(_auth: AuthContext, id: string): Promise<void> {
    await requestJson<any>(`/social-inbox/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async searchProducts(
    _auth: AuthContext,
    query: string,
    options: { locale?: 'en' | 'bn'; limit?: number; channel?: SocialChannel } = {},
  ): Promise<SocialProductMatch[]> {
    const params = new URLSearchParams({ query: query.trim() });
    if (options.locale) params.set('locale', options.locale);
    if (options.limit) params.set('limit', String(options.limit));
    const raw = await requestJson<any[]>(`/social-inbox/products?${params.toString()}`);
    return (Array.isArray(raw) ? raw : []).map((row) => ({
      id: String(row.id ?? ''),
      slug: String(row.slug ?? ''),
      nameEn: String(row.nameEn ?? ''),
      nameBn: String(row.nameBn ?? row.nameEn ?? ''),
      pricePoisha: Number(row.pricePoisha ?? 0),
      brand: row.brand ? String(row.brand) : null,
      fabric: row.fabric ? String(row.fabric) : null,
      imageUrl: row.imageUrl ? String(row.imageUrl) : null,
      productUrl: String(row.productUrl ?? ''),
      totalAvailable: Number(row.totalAvailable ?? 0),
      sizes: Array.isArray(row.sizes) ? row.sizes.map(String) : [],
      colors: Array.isArray(row.colors) ? row.colors.map(String) : [],
      variants: (Array.isArray(row.variants) ? row.variants : []).map((v: any) => ({
        id: String(v.id ?? ''),
        sku: String(v.sku ?? ''),
        color: String(v.color ?? ''),
        size: String(v.size ?? ''),
        pricePoisha: Number(v.pricePoisha ?? 0),
        availableByOutlet:
          v.availableByOutlet && typeof v.availableByOutlet === 'object'
            ? Object.fromEntries(
                Object.entries(v.availableByOutlet).map(([outletId, qty]) => [outletId, Number(qty) || 0]),
              )
            : {},
        totalAvailable: Number(v.totalAvailable ?? 0),
      })),
      suggestedReply: String(row.suggestedReply ?? ''),
    }));
  }
}

/* ── Reviews / Returns / Newsletter ────────────────────────────────────── */

function mapBackendReview(raw: any): Review {
  return {
    id: String(raw?.id ?? ''),
    productId: String(raw?.productId ?? ''),
    productName: raw?.productName ? String(raw.productName) : undefined,
    productNameBn: raw?.productNameBn ? String(raw.productNameBn) : undefined,
    customerId: String(raw?.customerId ?? ''),
    customerName: String(raw?.customerName ?? 'Verified Buyer'),
    rating: Number(raw?.rating ?? 5),
    comment: String(raw?.comment ?? ''),
    photoUrls: Array.isArray(raw?.photoUrls) ? raw.photoUrls.map(String) : [],
    sellerReply: raw?.sellerReply ? String(raw.sellerReply) : undefined,
    isApproved: raw?.isApproved !== false,
    verifiedPurchase: Boolean(raw?.verifiedPurchase),
    createdAt: String(raw?.createdAt ?? ''),
  };
}

function mapBackendReturnRequest(raw: any): ReturnRequest {
  const statusRaw = String(raw?.status ?? 'REQUESTED').toUpperCase();
  const status: ReturnRequestStatus = (RETURN_REQUEST_STATUSES as readonly string[]).includes(
    statusRaw,
  )
    ? (statusRaw as ReturnRequestStatus)
    : 'REQUESTED';
  const type = String(raw?.type ?? raw?.requestType ?? 'RETURN').toUpperCase() === 'EXCHANGE'
    ? 'EXCHANGE'
    : 'RETURN';
  return {
    id: String(raw?.id ?? ''),
    orderId: String(raw?.orderId ?? ''),
    orderNumber: raw?.orderNumber ? String(raw.orderNumber) : undefined,
    customerId: String(raw?.customerId ?? ''),
    customerName: raw?.customerName ? String(raw.customerName) : undefined,
    type,
    reason: String(raw?.reason ?? ''),
    status,
    adminNotes: raw?.adminNotes ? String(raw.adminNotes) : undefined,
    createdAt: String(raw?.createdAt ?? ''),
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

function mapBackendNewsletterSubscriber(raw: any): NewsletterSubscriber {
  return {
    id: String(raw?.id ?? ''),
    email: String(raw?.email ?? ''),
    createdAt: String(raw?.createdAt ?? ''),
  };
}

export class HttpReviewRepository implements ReviewRepository {
  async listApproved(productId?: string): Promise<Review[]> {
    const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const raw = await requestJson<any[]>(`/reviews${qs}`);
    return (Array.isArray(raw) ? raw : []).map(mapBackendReview);
  }

  async listAdmin(_auth: AuthContext, filters: ReviewAdminFilters = {}): Promise<Review[]> {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    if (filters.productId) params.set('productId', filters.productId);
    const qs = params.toString();
    const raw = await requestJson<any[]>(`/reviews/admin${qs ? `?${qs}` : ''}`);
    return (Array.isArray(raw) ? raw : []).map(mapBackendReview);
  }

  async create(_auth: AuthContext, input: CreateReviewInput): Promise<Review> {
    const raw = await requestJson<any>('/reviews', {
      method: 'POST',
      body: JSON.stringify({
        productId: input.productId,
        rating: input.rating,
        comment: input.comment,
        ...(input.customerName ? { customerName: input.customerName } : {}),
        ...(input.photoUrls && input.photoUrls.length > 0
          ? { photoUrls: input.photoUrls }
          : {}),
      }),
    });
    return mapBackendReview(raw);
  }

  async setApproval(_auth: AuthContext, id: string, isApproved: boolean): Promise<Review> {
    const raw = await requestJson<any>(`/reviews/${encodeURIComponent(id)}/approval`, {
      method: 'PATCH',
      body: JSON.stringify({ isApproved }),
    });
    return mapBackendReview(raw);
  }

  async reply(_auth: AuthContext, id: string, reply: string): Promise<Review> {
    const raw = await requestJson<any>(`/reviews/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply }),
    });
    return mapBackendReview(raw);
  }

  async remove(_auth: AuthContext, id: string): Promise<void> {
    await requestJson(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
}

export class HttpReturnRepository implements ReturnRepository {
  async list(_auth: AuthContext): Promise<ReturnRequest[]> {
    const raw = await requestJson<any[]>('/returns');
    return (Array.isArray(raw) ? raw : []).map(mapBackendReturnRequest);
  }

  async create(_auth: AuthContext, input: CreateReturnRequestInput): Promise<ReturnRequest> {
    const raw = await requestJson<any>('/returns', {
      method: 'POST',
      body: JSON.stringify({
        orderId: input.orderId,
        reason: input.reason,
        requestType: input.requestType ?? 'RETURN',
      }),
    });
    return mapBackendReturnRequest(raw);
  }

  async updateStatus(
    _auth: AuthContext,
    id: string,
    status: ReturnRequestStatus,
    adminNotes?: string,
  ): Promise<ReturnRequest> {
    const raw = await requestJson<any>(`/returns/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        ...(adminNotes !== undefined ? { adminNotes } : {}),
      }),
    });
    return mapBackendReturnRequest(raw);
  }
}

export class HttpNewsletterRepository implements NewsletterRepository {
  async subscribe(email: string): Promise<NewsletterSubscribeResult> {
    const raw = await requestJson<any>('/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    return {
      subscriber: mapBackendNewsletterSubscriber(raw),
      alreadySubscribed: Boolean(raw?.alreadySubscribed),
    };
  }

  async listAdmin(_auth: AuthContext): Promise<NewsletterSubscriber[]> {
    const raw = await requestJson<any[]>('/newsletter/admin');
    return (Array.isArray(raw) ? raw : []).map(mapBackendNewsletterSubscriber);
  }

  async removeAdmin(_auth: AuthContext, id: string): Promise<void> {
    await requestJson(`/newsletter/admin/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
}
