/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AuthorizationError,
  assertCan,
  assertDiscountWithinLimit,
  assertRefundWithinLimit,
  can,
  hasOutletAccess,
  scopeByOutlets,
} from '../../../features/auth-rbac/permissions';
import {
  InventoryReservationEngine,
  assertValidFulfillmentTransition,
  assertValidOrderPaymentTransition,
  type SimulatedGatewayOutcome,
} from '../../../features/payments/stateMachine';
import {
  computeDeliveryFeePoisha,
  evaluateCouponDiscountPoisha,
} from '../../../features/cart/cartMath';
import {
  canCustomerCancelOrder,
  normalizeBdPhone,
} from '../../../features/checkout/checkoutHelpers';
import {
  CheckoutInputSchema,
  CustomerProfileUpdateSchema,
  OrderRefundSchema,
  OutletCreateSchema,
  PlatformSettingsPatchSchema,
  ProductCreateWithVariantsSchema,
  StaffQuickOrderSchema,
  StaffUserSchema,
  type CheckoutInput,
  type CustomerProfileUpdateInput,
  type OutletCreateInput,
  type PlatformSettingsPatchInput,
  type ProductCreateWithVariantsInput,
  type StaffQuickOrderInput,
  type StaffUserInput,
  type StockAdjustmentInput,
  type StockTransferCreateInput,
} from '../../../shared/schemas/domain';
import {
  CourierPartner,
  DeliveryMethod,
  META_CONNECTED_SOCIAL_CHANNELS,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentAttemptStatus,
  PaymentProviderCode,
  Role,
  RETURN_REQUEST_STATUSES,
  SOCIAL_CHANNELS,
  SOCIAL_CHANNEL_LABELS,
  StockTransferStatus,
  type AuditLog,
  type AuthContext,
  type Category,
  type ContactAssignee,
  type ContactMessage,
  type ContactMessageAdminFilters,
  type ContactMessageListResult,
  type ContactMessageStatus,
  type ContactMessageSubmitInput,
  type ContactMessageSubmitResult,
  type Coupon,
  type Campaign,
  type CampaignCreateInput,
  type CreateReturnRequestInput,
  type CreateReviewInput,
  type Customer,
  type CustomerAddress,
  type DeliveryZone,
  type InventoryItem,
  type Invoice,
  type LoyaltyAccount,
  type NewsletterSubscribeResult,
  type NewsletterSubscriber,
  type Order,
  type Outlet,
  type PaymentAttempt,
  type Poisha,
  type Product,
  type Refund,
  type ReturnRequest,
  type ReturnRequestStatus,
  type Review,
  type Shipment,
  type SocialAccount,
  type SocialCannedReply,
  type SocialCannedReplyInput,
  type SocialChannel,
  type SocialChannelStatus,
  type SocialConversation,
  type SocialConversationDetail,
  type SocialConversationFilters,
  type SocialConversationStatus,
  type SocialCreateConversationInput,
  type SocialListResult,
  type SocialMessage,
  type SocialNote,
  type SocialProductMatch,
  type SocialReplyResult,
  type SocialStatus,
  type SocialUpdateConversationInput,
  type StockMovement,
  type StockTransfer,
  type User,
  type Variant,
  type WishlistItem,
} from '../../../shared/types/domain';
import { getCategoryPreviewImage } from '../../../features/catalog/productPreview';
import {
  computeProductStockRecord,
  filterAndRankProductsByQuery,
} from '../../../features/catalog/searchAndStock';
import { calculateLineTotalPoisha, calculateOrderTotals } from '../../../shared/utils/money';
import { assertValidSession, mockDbStore } from '../../mockDb';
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
import {
  ACTIVE_RETURN_STATUSES,
  isReturnTransitionAllowed,
} from '../../../features/returns/returnWorkflow';

import {
  DEMO_CUSTOMER_EMAIL,
  DEMO_CUSTOMER_PHONE,
  DEMO_OTP_CODE,
} from '../../../features/auth-rbac/authHelpers';

const failedLoginAttempts = new Map<string, { count: number; lockedUntil: number }>();

export class MockAuthRepository implements AuthRepository {
  private currentSession: AuthContext | null = null;

  async login(email: string, password: string): Promise<AuthContext> {
    await mockDbStore.simulateNetwork(false);
    const normalized = email.trim().toLowerCase();
    const lock = failedLoginAttempts.get(normalized);
    if (lock && lock.lockedUntil > Date.now()) {
      throw new Error('auth.rateLimited');
    }

    const db = mockDbStore.getDb();
    const cred = db.credentials.find(
      (c) => c.email.toLowerCase() === normalized && c.password === password,
    );
    if (!cred) {
      const nextCount = (lock?.count ?? 0) + 1;
      failedLoginAttempts.set(normalized, {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 30_000 : 0,
      });
      throw new Error('auth.invalidCredentials');
    }

    const user = db.users.find((u) => u.id === cred.userId && u.isActive);
    if (!user) {
      throw new Error('auth.invalidCredentials');
    }

    failedLoginAttempts.delete(normalized);
    const session: AuthContext = {
      user,
      token: `mock-jwt-${user.id}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
    this.currentSession = session;
    mockDbStore.saveSession(session);
    return session;
  }

  async register(name: string, email: string, password: string, phone?: string): Promise<AuthContext> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const normalized = email.trim().toLowerCase();
    if (db.credentials.find((c) => c.email.toLowerCase() === normalized)) {
      throw new Error('auth.emailTaken');
    }
    const userId = `u-${Date.now()}`;
    const user = {
      id: userId,
      email,
      phone: phone || '',
      name: name || email.split('@')[0],
      role: Role.Customer,
      outletIds: [],
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.users.push(user as any);
    db.credentials.push({ userId, email, password, role: Role.Customer, label: 'Customer', outletSummary: 'Own Orders' } as any);
    const session: AuthContext = {
      user: user as any,
      token: `mock-jwt-${userId}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
    this.currentSession = session;
    mockDbStore.saveSession(session);
    return session;
  }

  async sendOtp(phone: string): Promise<OtpSendResult> {
    await mockDbStore.simulateNetwork(true);
    const cleaned = normalizeBdPhone(phone);
    if (!/^01[3-9]\d{8}$/.test(cleaned)) {
      throw new Error('validation.bd_phone_invalid');
    }
    return { phone: cleaned, expiresInSeconds: 300, devOtp: DEMO_OTP_CODE };
  }

  async verifyOtp(phone: string, code: string): Promise<AuthContext> {
    await mockDbStore.simulateNetwork(false);
    const cleaned = normalizeBdPhone(phone);
    if (code.trim() !== DEMO_OTP_CODE) {
      throw new Error('auth.otpInvalid');
    }
    if (cleaned !== DEMO_CUSTOMER_PHONE) {
      throw new Error('auth.otpDemoPhoneOnly');
    }
    return this.login(DEMO_CUSTOMER_EMAIL, 'password123');
  }

  getGoogleLoginUrl(): string | null {
    return null;
  }

  async loginWithGoogleCode(_code: string): Promise<AuthContext> {
    throw new Error('auth.googleUnavailable');
  }

  getFacebookLoginUrl(): string | null {
    return null;
  }

  async loginWithFacebookCode(_code: string): Promise<AuthContext> {
    throw new Error('auth.facebookUnavailable');
  }

  async getSession(): Promise<AuthContext | null> {
    const session = this.currentSession ?? mockDbStore.loadSession();
    if (!session) return null;
    if (Date.parse(session.expiresAt) <= Date.now()) {
      await this.logout();
      return null;
    }
    this.currentSession = session;
    return session;
  }

  async logout(): Promise<void> {
    this.currentSession = null;
    mockDbStore.saveSession(null);
  }
}

export class MockProductRepository implements ProductRepository {
  async list(params: ProductFilterParams): Promise<ProductListResult> {
    await mockDbStore.simulateNetwork(true);
    const db = mockDbStore.getDb();
    let list = db.products.filter((p) => p.isPublished);
    let fuzzyMatched = false;

    if (params.categorySlug && params.categorySlug !== 'all') {
      const targetCat = db.categories.find((c) => c.slug === params.categorySlug);
      if (targetCat) {
        const childIds = db.categories
          .filter((c) => c.parentId === targetCat.id)
          .map((c) => c.id);
        const allowedCatIds = new Set([targetCat.id, ...childIds]);
        list = list.filter((p) => allowedCatIds.has(p.categoryId));
      }
    }

    if (params.query?.trim()) {
      const ranked = filterAndRankProductsByQuery(list, params.query);
      list = ranked.items;
      fuzzyMatched = ranked.fuzzyMatched;
    }

    if (params.discountedOnly) {
      list = list.filter((p) => p.discountPricePoisha !== null);
    }

    if (params.color || params.size || params.inStockOnly) {
      list = list.filter((p) => {
        const prodVariants = db.variants.filter((v) => v.productId === p.id);
        return prodVariants.some((v) => {
          if (params.color && v.colorName.toLowerCase() !== params.color.toLowerCase()) return false;
          if (params.size && v.size.toLowerCase() !== params.size.toLowerCase()) return false;
          if (params.inStockOnly) {
            const avail = db.inventory
              .filter((inv) => inv.variantId === v.id)
              .reduce((sum, inv) => sum + Math.max(0, inv.onHand - inv.reserved), 0);
            if (avail <= 0) return false;
          }
          return true;
        });
      });
    }

    if (params.minPricePoisha !== undefined) {
      list = list.filter((p) => (p.discountPricePoisha ?? p.basePricePoisha) >= params.minPricePoisha!);
    }
    if (params.maxPricePoisha !== undefined) {
      list = list.filter((p) => (p.discountPricePoisha ?? p.basePricePoisha) <= params.maxPricePoisha!);
    }

    if (!fuzzyMatched) {
      switch (params.sort) {
        case 'price_asc':
          list = [...list].sort(
            (a, b) => (a.discountPricePoisha ?? a.basePricePoisha) - (b.discountPricePoisha ?? b.basePricePoisha),
          );
          break;
        case 'price_desc':
          list = [...list].sort(
            (a, b) => (b.discountPricePoisha ?? b.basePricePoisha) - (a.discountPricePoisha ?? a.basePricePoisha),
          );
          break;
        case 'popular':
          list = [...list].sort((a, b) => b.rating - a.rating);
          break;
        case 'newest':
        default:
          list = [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          break;
      }
    }

    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 24;
    const start = (page - 1) * pageSize;
    const pageItems = list.slice(start, start + pageSize);
    const pageProductIds = new Set(pageItems.map((p) => p.id));
    const pageVariants = db.variants.filter((v) => pageProductIds.has(v.productId));
    const stockByProduct = computeProductStockRecord(pageVariants, db.inventory);
    const items = pageItems.map((product) => {
      const sizes = [
        ...new Set(
          db.variants
            .filter((v) => v.productId === product.id)
            .map((v) => v.size),
        ),
      ];
      return sizes.length > 0 ? { ...product, sizes } : product;
    });

    return {
      items,
      total: list.length,
      fuzzyMatched,
      stockByProduct,
    };
  }

  async getBySlug(slug: string): Promise<ProductDetailAggregate | null> {
    await mockDbStore.simulateNetwork(true);
    const db = mockDbStore.getDb();
    const product = db.products.find((p) => p.slug === slug);
    if (!product) return null;
    const category = db.categories.find((c) => c.id === product.categoryId)!;
    const images = db.productImages
      .filter((img) => img.productId === product.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const variants = db.variants.filter((v) => v.productId === product.id);
    const variantIds = new Set(variants.map((v) => v.id));
    const inventory = db.inventory.filter((inv) => variantIds.has(inv.variantId));
    return { product, category, images, variants, inventory };
  }

  async getBatch(ids: string[]): Promise<ProductDetailAggregate[]> {
    await mockDbStore.simulateNetwork(true);
    const db = mockDbStore.getDb();
    const products = db.products.filter((p) => ids.includes(p.id));
    return products.map((product) => {
      const category = db.categories.find((c) => c.id === product.categoryId)!;
      const images = db.productImages
        .filter((img) => img.productId === product.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const variants = db.variants.filter((v) => v.productId === product.id);
      const variantIds = new Set(variants.map((v) => v.id));
      const inventory = db.inventory.filter((inv) => variantIds.has(inv.variantId));
      return { product, category, images, variants, inventory };
    });
  }

  async listCategories(): Promise<Category[]> {
    await mockDbStore.simulateNetwork(false);
    return [...mockDbStore.getDb().categories].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async listCatalogIndex(): Promise<{ products: Product[]; variants: Variant[] }> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    return {
      products: [...db.products],
      variants: [...db.variants],
    };
  }

  async create(auth: AuthContext, input: Omit<Product, 'id' | 'createdAt'>): Promise<Product> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'catalog:create');
    const db = mockDbStore.getDb();
    const created: Product = {
      ...input,
      id: `prod-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    db.products.unshift(created);
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: null,
      action: 'catalog:create',
      entityType: 'product',
      entityId: created.id,
      beforeSummary: null,
      afterSummary: created.nameEn,
      createdAt: created.createdAt,
    });
    mockDbStore.persist();
    return created;
  }

  async createWithVariants(
    auth: AuthContext,
    rawInput: ProductCreateWithVariantsInput,
  ): Promise<ProductDetailAggregate> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'catalog:create');
    const input = ProductCreateWithVariantsSchema.parse(rawInput);
    const db = mockDbStore.getDb();

    if (db.products.some((p) => p.slug === input.slug)) {
      throw new Error(`Slug "${input.slug}" already exists`);
    }
    const category = db.categories.find((c) => c.id === input.categoryId);
    if (!category) {
      throw new Error(`Category "${input.categoryId}" not found`);
    }

    const now = new Date().toISOString();
    const productId = `prod-${Date.now()}`;
    const product: Product = {
      id: productId,
      categoryId: input.categoryId,
      slug: input.slug,
      nameEn: input.nameEn,
      nameBn: input.nameBn,
      brand: input.brand,
      fabric: input.fabric,
      descriptionEn: input.descriptionEn,
      descriptionBn: input.descriptionBn,
      basePricePoisha: input.basePricePoisha,
      discountPricePoisha: input.discountPricePoisha,
      rating: 4.8,
      tags: input.tags,
      isPublished: input.isPublished,
      createdAt: now,
    };
    db.products.unshift(product);

    const previewUrl = getCategoryPreviewImage(input.categoryId);
    const images = input.colors.map((c, idx) => ({
      id: `img-${productId}-${idx}`,
      productId,
      colorName: c.colorName,
      colorHex: c.colorHex,
      url: previewUrl,
      altText: `${input.nameEn} in ${c.colorName}`,
      sortOrder: idx,
    }));
    db.productImages.push(...images);

    const effectivePoisha = input.discountPricePoisha ?? input.basePricePoisha;
    const skuPrefix = `ALP-${String(db.products.length).padStart(2, '0')}`;
    const createdVariants: Variant[] = [];
    const createdInventory: InventoryItem[] = [];

    for (const c of input.colors) {
      for (const size of input.sizes) {
        const variant: Variant = {
          id: `var-${productId}-${c.colorName.toLowerCase().replace(/\s+/g, '-')}-${size.toLowerCase()}`,
          productId,
          sku: `${skuPrefix}-${c.colorName.slice(0, 3).toUpperCase()}-${size.toUpperCase()}`,
          colorName: c.colorName,
          colorHex: c.colorHex,
          size,
          priceOverridePoisha: null,
          costPoisha: Math.round(effectivePoisha * 0.58),
        };
        createdVariants.push(variant);
        db.variants.push(variant);

        for (const outlet of db.outlets) {
          const inv: InventoryItem = {
            variantId: variant.id,
            outletId: outlet.id,
            onHand: input.initialStockPerOutlet,
            reserved: 0,
            reorderLevel: 3,
            updatedAt: now,
          };
          createdInventory.push(inv);
          db.inventory.push(inv);
        }
      }
    }

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: null,
      action: 'catalog:create',
      entityType: 'product',
      entityId: product.id,
      beforeSummary: null,
      afterSummary: `${product.nameEn} (${createdVariants.length} variants)`,
      createdAt: now,
    });
    mockDbStore.persist();
    return {
      product,
      category,
      images,
      variants: createdVariants,
      inventory: createdInventory,
    };
  }

  async update(auth: AuthContext, id: string, patch: Partial<Product>): Promise<Product> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'catalog:update');
    const db = mockDbStore.getDb();
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found');
    const prev = db.products[idx];
    const updated = { ...prev, ...patch };
    db.products[idx] = updated;
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: null,
      action: 'catalog:update',
      entityType: 'product',
      entityId: id,
      beforeSummary: `price=${prev.basePricePoisha}, pub=${prev.isPublished}`,
      afterSummary: `price=${updated.basePricePoisha}, pub=${updated.isPublished}`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return updated;
  }
}

type MockDb = ReturnType<typeof mockDbStore.getDb>;

/** Credits 1 loyalty point per BDT 100 (10,000 poisha) once per paid order. */
function mockAwardLoyalty(db: MockDb, order: Order): void {
  if (order.paymentStatus !== OrderPaymentStatus.Paid) return;
  const points = Math.floor(order.grandTotalPoisha / 10000);
  if (!order.customerId || points <= 0) return;
  db.loyaltyLedger ??= [];
  if (db.loyaltyLedger.some((e) => e.orderId === order.id && e.reason === 'ORDER_PAID')) {
    return;
  }
  db.loyaltyLedger.push({
    id: `loy-${Date.now()}-${db.loyaltyLedger.length}`,
    customerId: order.customerId,
    points,
    reason: 'ORDER_PAID',
    orderId: order.id,
    createdAt: new Date().toISOString(),
  });
}

/** Reverses a prior ORDER_PAID entry once when an order is fully refunded. */
function mockReverseLoyalty(db: MockDb, order: Order): void {
  db.loyaltyLedger ??= [];
  const awarded = db.loyaltyLedger.find(
    (e) => e.orderId === order.id && e.reason === 'ORDER_PAID',
  );
  if (!awarded || awarded.points <= 0) return;
  if (db.loyaltyLedger.some((e) => e.orderId === order.id && e.reason === 'ORDER_REFUNDED')) {
    return;
  }
  db.loyaltyLedger.push({
    id: `loy-${Date.now()}-${db.loyaltyLedger.length}`,
    customerId: order.customerId,
    points: -Math.abs(awarded.points),
    reason: 'ORDER_REFUNDED',
    orderId: order.id,
    createdAt: new Date().toISOString(),
  });
}

export class MockOrderRepository implements OrderRepository {
  async list(auth: AuthContext, filters?: OrderFilterParams): Promise<Order[]> {
    await mockDbStore.simulateNetwork(true);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();

    let rows: Order[];
    if (valid.user.role === Role.Customer) {
      assertCan(valid.user, 'order:read:own');
      const customerIds = new Set(
        db.customers.filter((c) => c.userId === valid.user.id).map((c) => c.id),
      );
      rows = db.orders.filter((o) => customerIds.has(o.customerId));
    } else {
      assertCan(valid.user, 'order:read:outlet');
      rows = scopeByOutlets(valid.user, db.orders, filters?.outletId);
    }

    if (filters?.fulfillmentStatus) {
      rows = rows.filter((o) => o.fulfillmentStatus === filters.fulfillmentStatus);
    }
    if (filters?.channel) {
      rows = rows.filter((o) => o.channel === filters.channel);
    }
    if (filters?.query?.trim()) {
      const q = filters.query.trim().toLowerCase();
      rows = rows.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.shippingAddress.recipientName.toLowerCase().includes(q) ||
          o.shippingAddress.phone.includes(q),
      );
    }

    return [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async getById(auth: AuthContext, orderId: string): Promise<Order | null> {
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;

    if (valid.user.role === Role.Customer) {
      const cust = db.customers.find((c) => c.id === order.customerId);
      if (!cust || cust.userId !== valid.user.id) {
        throw new AuthorizationError('Cannot view another customer order');
      }
      return order;
    }

    if (!hasOutletAccess(valid.user, order.outletId)) {
      throw new AuthorizationError('Order belongs to another outlet');
    }
    return order;
  }

  async getOrderBundle(auth: AuthContext, orderId: string): Promise<OrderTrackingBundle | null> {
    const order = await this.getById(auth, orderId);
    if (!order) return null;
    const db = mockDbStore.getDb();
    const outlet = db.outlets.find((o) => o.id === order.outletId) ?? db.outlets[0];
    const attempts = db.payments
      .filter((p) => p.orderId === order.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const invoice = db.invoices.find((inv) => inv.orderId === order.id) ?? null;
    const shipment = db.shipments.find((s) => s.orderId === order.id) ?? null;
    return { order, outlet, attempts, invoice, shipment };
  }

  private ensureInvoiceForOrder(order: Order): Invoice {
    const db = mockDbStore.getDb();
    const existing = db.invoices.find((inv) => inv.orderId === order.id);
    if (existing) return existing;
    const outlet = db.outlets.find((o) => o.id === order.outletId);
    const prefix = outlet?.invoicePrefix ?? 'OUT01';
    const inv: Invoice = {
      id: `inv-${order.id}`,
      invoiceNumber: `${prefix}-2026-${String(1000 + db.invoices.length + 1)}`,
      orderId: order.id,
      outletId: order.outletId,
      issuedAt: new Date().toISOString(),
      subtotalPoisha: order.subtotalPoisha,
      discountPoisha: order.discountPoisha,
      vatPoisha: order.vatPoisha,
      deliveryFeePoisha: order.deliveryFeePoisha,
      grandTotalPoisha: order.grandTotalPoisha,
    };
    db.invoices.unshift(inv);
    return inv;
  }

  async createCheckoutOrder(
    rawInput: CheckoutInput,
    staffAuth?: AuthContext,
  ): Promise<{ order: Order; initialAttempt: PaymentAttempt | null }> {
    await mockDbStore.simulateNetwork(false);
    const input = CheckoutInputSchema.parse(rawInput);
    const db = mockDbStore.getDb();

    if (staffAuth && staffAuth.user.role !== Role.Customer) {
      const valid = assertValidSession(staffAuth);
      assertCan(valid.user, 'order:create:social', { outletId: input.outletId });
    }

    const existing = db.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (existing) {
      const attempt = db.payments.find((p) => p.orderId === existing.id) ?? null;
      return { order: existing, initialAttempt: attempt };
    }

    const existingCustomer = db.customers.find((c) => c.phone === input.shippingAddress.phone);
    if (existingCustomer?.isBlocked) {
      throw new Error(`Customer blocked: ${existingCustomer.blockReason ?? 'Policy restriction'}`);
    }
    if (
      input.paymentMethod === PaymentProviderCode.Cod &&
      existingCustomer &&
      existingCustomer.codFailedCount >= db.settings.codFailBlockThreshold
    ) {
      throw new Error(
        'COD is restricted for this phone number due to prior failed deliveries. Please pay via bKash or SSLCommerz.',
      );
    }

    const engine = new InventoryReservationEngine(db.inventory);
    const orderId = `ord-${Date.now()}`;
    const resolvedItems = input.items.map((line, idx) => {
      const variant = db.variants.find((v) => v.sku === line.variantSku);
      if (!variant) throw new Error(`Unknown variant SKU: ${line.variantSku}`);
      const product = db.products.find((p) => p.id === variant.productId);
      if (!product) throw new Error(`Missing product for ${line.variantSku}`);
      const unitPricePoisha =
        variant.priceOverridePoisha ?? product.discountPricePoisha ?? product.basePricePoisha;
      return {
        id: `oi-${orderId}-${idx}`,
        orderId,
        variantId: variant.id,
        sku: variant.sku,
        productName: product.nameEn,
        colorName: variant.colorName,
        size: variant.size,
        qty: line.qty,
        unitPricePoisha,
        lineTotalPoisha: calculateLineTotalPoisha(unitPricePoisha, line.qty),
      };
    });

    const reserveRes = engine.reserve(
      orderId,
      input.outletId,
      resolvedItems.map((i) => ({ variantId: i.variantId, qty: i.qty })),
    );
    if (!reserveRes.ok) {
      throw new Error(reserveRes.error ?? 'Insufficient stock');
    }

    const rawSubtotal = resolvedItems.reduce((sum, i) => sum + i.lineTotalPoisha, 0);
    const coupon = input.couponCode
      ? db.coupons.find((c) => c.code.toUpperCase() === input.couponCode?.trim().toUpperCase()) ??
        null
      : null;
    const { discountPoisha } = evaluateCouponDiscountPoisha(coupon, rawSubtotal);
    if (coupon && discountPoisha > 0) {
      coupon.usedCount += 1;
    }

    const zone =
      input.deliveryMethod === DeliveryMethod.OutletPickup
        ? db.deliveryZones.find((z) => z.code === 'OUTLET_PICKUP')
        : db.deliveryZones.find((z) => z.id === input.deliveryZoneId) ?? db.deliveryZones[0];

    const deliveryFeePoisha = computeDeliveryFeePoisha(zone, rawSubtotal - discountPoisha);

    const totals = calculateOrderTotals({
      lineTotalsPoisha: resolvedItems.map((i) => i.lineTotalPoisha),
      discountPoisha,
      vatRatePercent: db.settings.vatRatePercent,
      deliveryFeePoisha,
    });

    const customerId = existingCustomer?.id ?? `cust-${Date.now()}`;
    if (!existingCustomer) {
      db.customers.push({
        id: customerId,
        userId: staffAuth?.user.role === Role.Customer ? staffAuth.user.id : null,
        name: input.shippingAddress.recipientName,
        phone: input.shippingAddress.phone,
        email: input.email || null,
        tags: ['New'],
        notes: '',
        codFailedCount: 0,
        isBlocked: false,
        blockReason: null,
        lifetimeValuePoisha: 0,
        createdAt: new Date().toISOString(),
      });
    }

    const now = new Date().toISOString();
    const isCod = input.paymentMethod === PaymentProviderCode.Cod;
    const order: Order = {
      id: orderId,
      orderNumber: `ALP-2026-${1000 + db.orders.length + 1}`,
      idempotencyKey: input.idempotencyKey,
      outletId: input.outletId,
      customerId,
      staffId: staffAuth && staffAuth.user.role !== Role.Customer ? staffAuth.user.id : null,
      channel: input.channel,
      utmSource: input.utmSource,
      deliveryMethod: input.deliveryMethod,
      deliveryZoneId: zone?.id ?? null,
      shippingAddress: input.shippingAddress,
      deliveryNotes: input.deliveryNotes,
      paymentMethod: input.paymentMethod,
      paymentStatus: isCod ? OrderPaymentStatus.CodPending : OrderPaymentStatus.PendingPayment,
      fulfillmentStatus: isCod ? OrderFulfillmentStatus.Confirmed : OrderFulfillmentStatus.Pending,
      subtotalPoisha: totals.subtotalPoisha,
      discountPoisha: totals.discountPoisha,
      vatPoisha: totals.vatPoisha,
      deliveryFeePoisha: totals.deliveryFeePoisha,
      grandTotalPoisha: totals.grandTotalPoisha,
      couponCode: discountPoisha > 0 && coupon ? coupon.code : null,
      reservationExpiresAt: new Date(
        Date.now() + db.settings.reservationTtlMinutes * 60 * 1000,
      ).toISOString(),
      items: resolvedItems,
      createdAt: now,
      updatedAt: now,
    };

    for (const item of resolvedItems) {
      const inv = db.inventory.find(
        (r) => r.variantId === item.variantId && r.outletId === input.outletId,
      );
      if (inv) {
        inv.reserved += item.qty;
        inv.updatedAt = now;
      }
    }

    const attempt: PaymentAttempt = {
      id: `pay-${orderId}-1`,
      orderId,
      provider: input.paymentMethod,
      attemptStatus: isCod ? PaymentAttemptStatus.Pending : PaymentAttemptStatus.Initiated,
      amountPoisha: totals.grandTotalPoisha,
      gatewayPaymentId: isCod ? null : `GW-${Date.now()}`,
      trxId: null,
      failureReason: null,
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(order);
    db.payments.unshift(attempt);
    if (isCod) {
      this.ensureInvoiceForOrder(order);
    }
    mockDbStore.persist();
    return { order, initialAttempt: attempt };
  }

  async createStaffOrder(
    auth: AuthContext,
    rawInput: StaffQuickOrderInput,
  ): Promise<OrderTrackingBundle> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const input = StaffQuickOrderSchema.parse(rawInput);
    assertCan(valid.user, 'order:create:social', { outletId: input.outletId });

    if (input.staffDiscountPercent > 0) {
      assertCan(valid.user, 'order:discount:apply', { outletId: input.outletId });
      assertDiscountWithinLimit(valid.user.role, input.staffDiscountPercent);
    }

    const db = mockDbStore.getDb();
    const existing = db.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (existing) {
      const bundle = await this.getOrderBundle(valid, existing.id);
      if (bundle) return bundle;
    }

    const existingCustomer = db.customers.find((c) => c.phone === input.shippingAddress.phone);
    if (existingCustomer?.isBlocked) {
      throw new Error(`Customer blocked: ${existingCustomer.blockReason ?? 'Policy restriction'}`);
    }
    if (
      input.paymentMethod === PaymentProviderCode.Cod &&
      !input.collectPaymentNow &&
      existingCustomer &&
      existingCustomer.codFailedCount >= db.settings.codFailBlockThreshold
    ) {
      throw new Error(
        'COD is restricted for this phone number due to prior failed deliveries. Collect upfront payment or choose bKash/SSLCommerz.',
      );
    }

    const engine = new InventoryReservationEngine(db.inventory);
    const orderId = `ord-${Date.now()}`;
    const resolvedItems = input.items.map((line, idx) => {
      const variant = db.variants.find((v) => v.sku === line.variantSku);
      if (!variant) throw new Error(`Unknown variant SKU: ${line.variantSku}`);
      const product = db.products.find((p) => p.id === variant.productId);
      if (!product) throw new Error(`Missing product for ${line.variantSku}`);
      const unitPricePoisha =
        variant.priceOverridePoisha ?? product.discountPricePoisha ?? product.basePricePoisha;
      return {
        id: `oi-${orderId}-${idx}`,
        orderId,
        variantId: variant.id,
        sku: variant.sku,
        productName: product.nameEn,
        colorName: variant.colorName,
        size: variant.size,
        qty: line.qty,
        unitPricePoisha,
        lineTotalPoisha: calculateLineTotalPoisha(unitPricePoisha, line.qty),
      };
    });

    const reserveRes = engine.reserve(
      orderId,
      input.outletId,
      resolvedItems.map((i) => ({ variantId: i.variantId, qty: i.qty })),
    );
    if (!reserveRes.ok) {
      throw new Error(reserveRes.error ?? 'Insufficient stock');
    }

    const rawSubtotal = resolvedItems.reduce((sum, i) => sum + i.lineTotalPoisha, 0);
    const coupon = input.couponCode
      ? db.coupons.find((c) => c.code.toUpperCase() === input.couponCode?.trim().toUpperCase()) ?? null
      : null;
    const { discountPoisha: couponDiscountPoisha } = evaluateCouponDiscountPoisha(coupon, rawSubtotal);
    const staffDiscountPoisha = Math.round((rawSubtotal * input.staffDiscountPercent) / 100);
    const discountPoisha = Math.min(rawSubtotal, couponDiscountPoisha + staffDiscountPoisha);
    if (coupon && couponDiscountPoisha > 0) {
      coupon.usedCount += 1;
    }

    const zone =
      input.deliveryMethod === DeliveryMethod.OutletPickup
        ? db.deliveryZones.find((z) => z.code === 'OUTLET_PICKUP')
        : db.deliveryZones.find((z) => z.id === input.deliveryZoneId) ?? db.deliveryZones[0];
    const deliveryFeePoisha = computeDeliveryFeePoisha(zone, rawSubtotal - discountPoisha);

    const totals = calculateOrderTotals({
      lineTotalsPoisha: resolvedItems.map((i) => i.lineTotalPoisha),
      discountPoisha,
      vatRatePercent: db.settings.vatRatePercent,
      deliveryFeePoisha,
    });

    const customerId = existingCustomer?.id ?? `cust-${Date.now()}`;
    if (!existingCustomer) {
      db.customers.push({
        id: customerId,
        userId: null,
        name: input.shippingAddress.recipientName,
        phone: input.shippingAddress.phone,
        email: input.email || null,
        tags: [input.channel === 'pos' ? 'POS' : 'Social'],
        notes: '',
        codFailedCount: 0,
        isBlocked: false,
        blockReason: null,
        lifetimeValuePoisha: 0,
        createdAt: new Date().toISOString(),
      });
    }

    const now = new Date().toISOString();
    const isPaidNow = input.collectPaymentNow;
    const isCod = input.paymentMethod === PaymentProviderCode.Cod;
    const isPosDelivered = isPaidNow && input.deliveryMethod === DeliveryMethod.OutletPickup;

    const order: Order = {
      id: orderId,
      orderNumber: `ALP-2026-${1000 + db.orders.length + 1}`,
      idempotencyKey: input.idempotencyKey,
      outletId: input.outletId,
      customerId,
      staffId: valid.user.id,
      channel: input.channel,
      utmSource: input.utmSource,
      deliveryMethod: input.deliveryMethod,
      deliveryZoneId: zone?.id ?? null,
      shippingAddress: input.shippingAddress,
      deliveryNotes: input.deliveryNotes,
      paymentMethod: input.paymentMethod,
      paymentStatus: isPaidNow
        ? OrderPaymentStatus.Paid
        : isCod
          ? OrderPaymentStatus.CodPending
          : OrderPaymentStatus.PendingPayment,
      fulfillmentStatus: isPosDelivered
        ? OrderFulfillmentStatus.Delivered
        : isPaidNow || isCod
          ? OrderFulfillmentStatus.Confirmed
          : OrderFulfillmentStatus.Pending,
      subtotalPoisha: totals.subtotalPoisha,
      discountPoisha: totals.discountPoisha,
      vatPoisha: totals.vatPoisha,
      deliveryFeePoisha: totals.deliveryFeePoisha,
      grandTotalPoisha: totals.grandTotalPoisha,
      couponCode:
        couponDiscountPoisha > 0 && coupon
          ? coupon.code
          : input.staffDiscountPercent > 0
            ? `STAFF-${input.staffDiscountPercent}%`
            : null,
      reservationExpiresAt: isPaidNow
        ? null
        : new Date(Date.now() + db.settings.reservationTtlMinutes * 60 * 1000).toISOString(),
      items: resolvedItems,
      createdAt: now,
      updatedAt: now,
    };

    for (const item of resolvedItems) {
      const inv = db.inventory.find(
        (r) => r.variantId === item.variantId && r.outletId === input.outletId,
      );
      if (inv) {
        if (isPaidNow) {
          const before = inv.onHand;
          inv.onHand = Math.max(0, inv.onHand - item.qty);
          inv.updatedAt = now;
          db.stockMovements.unshift({
            id: `mov-${order.id}-${item.variantId}`,
            variantId: item.variantId,
            outletId: order.outletId,
            beforeOnHand: before,
            delta: -item.qty,
            afterOnHand: inv.onHand,
            reason: 'sale',
            referenceType: 'order',
            referenceId: order.id,
            actorId: valid.user.id,
            createdAt: now,
          });
        } else {
          inv.reserved += item.qty;
          inv.updatedAt = now;
        }
      }
    }

    if (isPaidNow && existingCustomer) {
      existingCustomer.lifetimeValuePoisha += totals.grandTotalPoisha;
    }

    const attempt: PaymentAttempt = {
      id: `pay-${orderId}-1`,
      orderId,
      provider: input.paymentMethod,
      attemptStatus: isPaidNow
        ? PaymentAttemptStatus.Success
        : isCod
          ? PaymentAttemptStatus.Pending
          : PaymentAttemptStatus.Initiated,
      amountPoisha: totals.grandTotalPoisha,
      gatewayPaymentId: isCod ? null : `GW-${Date.now()}`,
      trxId: isPaidNow ? `POS-${Date.now().toString().slice(-6)}` : null,
      failureReason: null,
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(order);
    db.payments.unshift(attempt);
    if (isPaidNow) mockAwardLoyalty(db, order);
    const invoice = isPaidNow || isCod ? this.ensureInvoiceForOrder(order) : null;

    if (input.staffDiscountPercent > 0) {
      db.auditLogs.unshift({
        id: `aud-${Date.now()}-disc`,
        actorId: valid.user.id,
        actorRole: valid.user.role,
        outletId: order.outletId,
        action: 'order:discount:apply',
        entityType: 'order',
        entityId: order.id,
        beforeSummary: `${rawSubtotal} poisha`,
        afterSummary: `${input.staffDiscountPercent}% staff discount (${discountPoisha} poisha)`,
        createdAt: now,
      });
    }

    mockDbStore.persist();
    const outlet = db.outlets.find((o) => o.id === order.outletId) ?? db.outlets[0];
    return { order, outlet, attempts: [attempt], invoice, shipment: null };
  }

  async collectCodPayment(auth: AuthContext, orderId: string): Promise<Order> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');
    assertCan(valid.user, 'payment:collect_cod', { outletId: order.outletId });

    if (order.paymentStatus === OrderPaymentStatus.Paid) {
      return order;
    }
    assertValidOrderPaymentTransition(order.paymentStatus, OrderPaymentStatus.Paid);

    const now = new Date().toISOString();
    for (const item of order.items) {
      const inv = db.inventory.find(
        (r) => r.variantId === item.variantId && r.outletId === order.outletId,
      );
      if (inv && inv.reserved >= item.qty) {
        const before = inv.onHand;
        inv.reserved = Math.max(0, inv.reserved - item.qty);
        inv.onHand = Math.max(0, inv.onHand - item.qty);
        inv.updatedAt = now;
        db.stockMovements.unshift({
          id: `mov-cod-${order.id}-${item.variantId}`,
          variantId: item.variantId,
          outletId: order.outletId,
          beforeOnHand: before,
          delta: -item.qty,
          afterOnHand: inv.onHand,
          reason: 'sale',
          referenceType: 'order',
          referenceId: order.id,
          actorId: valid.user.id,
          createdAt: now,
        });
      }
    }

    order.paymentStatus = OrderPaymentStatus.Paid;
    order.reservationExpiresAt = null;
    order.updatedAt = now;

    const latestAttempt = db.payments.find((p) => p.orderId === order.id);
    if (latestAttempt) {
      latestAttempt.attemptStatus = PaymentAttemptStatus.Success;
      latestAttempt.trxId = `COD-${Date.now().toString().slice(-6)}`;
      latestAttempt.updatedAt = now;
    }
    const cust = db.customers.find((c) => c.id === order.customerId);
    if (cust) {
      cust.lifetimeValuePoisha += order.grandTotalPoisha;
    }
    mockAwardLoyalty(db, order);
    this.ensureInvoiceForOrder(order);
    db.auditLogs.unshift({
      id: `aud-cod-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'payment:collect_cod',
      entityType: 'order',
      entityId: order.id,
      beforeSummary: OrderPaymentStatus.CodPending,
      afterSummary: OrderPaymentStatus.Paid,
      createdAt: now,
    });
    mockDbStore.persist();
    return order;
  }

  async transitionStatus(
    auth: AuthContext,
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
  ): Promise<Order> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');

    if (nextStatus === OrderFulfillmentStatus.Cancelled) {
      const isPostShip =
        order.fulfillmentStatus === OrderFulfillmentStatus.Shipped ||
        order.fulfillmentStatus === OrderFulfillmentStatus.Delivered;
      assertCan(
        valid.user,
        isPostShip ? 'order:cancel:post_ship' : 'order:cancel:pre_ship',
        { outletId: order.outletId },
      );
    } else {
      assertCan(valid.user, 'order:update:status', { outletId: order.outletId });
    }

    const prevStatus = order.fulfillmentStatus;
    assertValidFulfillmentTransition(prevStatus, nextStatus);

    const now = new Date().toISOString();
    if (nextStatus === OrderFulfillmentStatus.Cancelled) {
      for (const item of order.items) {
        const inv = db.inventory.find(
          (r) => r.variantId === item.variantId && r.outletId === order.outletId,
        );
        if (inv) {
          if (inv.reserved >= item.qty) {
            inv.reserved = Math.max(0, inv.reserved - item.qty);
          } else if (order.paymentStatus === OrderPaymentStatus.Paid) {
            const before = inv.onHand;
            inv.onHand += item.qty;
            db.stockMovements.unshift({
              id: `mov-cancel-${order.id}-${item.variantId}-${Date.now()}`,
              variantId: item.variantId,
              outletId: order.outletId,
              beforeOnHand: before,
              delta: item.qty,
              afterOnHand: inv.onHand,
              reason: 'cancel_restock',
              referenceType: 'order',
              referenceId: order.id,
              actorId: valid.user.id,
              createdAt: now,
            });
          }
          inv.updatedAt = now;
        }
      }
      if (
        order.paymentStatus === OrderPaymentStatus.PendingPayment ||
        order.paymentStatus === OrderPaymentStatus.CodPending ||
        order.paymentStatus === OrderPaymentStatus.PaymentFailed
      ) {
        order.paymentStatus = OrderPaymentStatus.Cancelled;
      }
      order.reservationExpiresAt = null;
    }

    order.fulfillmentStatus = nextStatus;
    order.updatedAt = now;
    db.auditLogs.unshift({
      id: `aud-st-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'order:update:status',
      entityType: 'order',
      entityId: order.id,
      beforeSummary: prevStatus,
      afterSummary: nextStatus,
      createdAt: now,
    });
    mockDbStore.persist();
    return order;
  }

  async verifyPayment(
    orderId: string,
    attemptId: string,
    outcome: SimulatedGatewayOutcome = 'success',
  ): Promise<{ order: Order; attempt: PaymentAttempt }> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    const attempt = db.payments.find((p) => p.id === attemptId && p.orderId === orderId);
    if (!order || !attempt) throw new Error('Order or payment attempt not found');

    if (order.paymentStatus === OrderPaymentStatus.Paid) {
      return { order, attempt };
    }

    const now = new Date().toISOString();
    if (outcome === 'success') {
      assertValidOrderPaymentTransition(order.paymentStatus, OrderPaymentStatus.Paid);
      for (const item of order.items) {
        const inv = db.inventory.find(
          (r) => r.variantId === item.variantId && r.outletId === order.outletId,
        );
        if (inv) {
          const before = inv.onHand;
          inv.reserved = Math.max(0, inv.reserved - item.qty);
          inv.onHand = Math.max(0, inv.onHand - item.qty);
          inv.updatedAt = now;
          db.stockMovements.unshift({
            id: `mov-${order.id}-${item.variantId}`,
            variantId: item.variantId,
            outletId: order.outletId,
            beforeOnHand: before,
            delta: -item.qty,
            afterOnHand: inv.onHand,
            reason: 'sale',
            referenceType: 'order',
            referenceId: order.id,
            actorId: order.staffId,
            createdAt: now,
          });
        }
      }
      order.paymentStatus = OrderPaymentStatus.Paid;
      order.fulfillmentStatus = OrderFulfillmentStatus.Confirmed;
      order.reservationExpiresAt = null;
      attempt.attemptStatus = PaymentAttemptStatus.Success;
      attempt.trxId = `TRX-${Date.now()}`;
      mockAwardLoyalty(db, order);
      this.ensureInvoiceForOrder(order);
    } else {
      assertValidOrderPaymentTransition(order.paymentStatus, OrderPaymentStatus.PaymentFailed);
      for (const item of order.items) {
        const inv = db.inventory.find(
          (r) => r.variantId === item.variantId && r.outletId === order.outletId,
        );
        if (inv) {
          inv.reserved = Math.max(0, inv.reserved - item.qty);
          inv.updatedAt = now;
        }
      }
      order.paymentStatus = OrderPaymentStatus.PaymentFailed;
      attempt.attemptStatus =
        outcome === 'timeout'
          ? PaymentAttemptStatus.Timeout
          : outcome === 'user_cancelled'
            ? PaymentAttemptStatus.Cancelled
            : PaymentAttemptStatus.Failed;
      attempt.failureReason = `Simulated gateway outcome: ${outcome}`;
    }

    order.updatedAt = now;
    attempt.updatedAt = now;
    mockDbStore.persist();
    return { order, attempt };
  }

  async retryPayment(
    orderId: string,
    nextPaymentMethod?: PaymentProviderCode,
  ): Promise<{ order: Order; attempt: PaymentAttempt | null }> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');

    const method = nextPaymentMethod ?? order.paymentMethod;
    const customer = db.customers.find((c) => c.id === order.customerId);
    if (
      method === PaymentProviderCode.Cod &&
      customer &&
      customer.codFailedCount >= db.settings.codFailBlockThreshold
    ) {
      throw new Error(
        'COD is restricted for this phone number due to prior failed deliveries. Please pay via bKash or SSLCommerz.',
      );
    }

    const nextPayStatus =
      method === PaymentProviderCode.Cod
        ? OrderPaymentStatus.CodPending
        : OrderPaymentStatus.PendingPayment;

    assertValidOrderPaymentTransition(order.paymentStatus, nextPayStatus);

    const engine = new InventoryReservationEngine(db.inventory);
    const reserveRes = engine.reserve(
      `${order.id}-retry-${Date.now()}`,
      order.outletId,
      order.items.map((i) => ({ variantId: i.variantId, qty: i.qty })),
    );
    if (!reserveRes.ok) {
      throw new Error(reserveRes.error ?? 'Insufficient stock to retry payment');
    }

    const now = new Date().toISOString();
    for (const item of order.items) {
      const inv = db.inventory.find(
        (r) => r.variantId === item.variantId && r.outletId === order.outletId,
      );
      if (inv) {
        inv.reserved += item.qty;
        inv.updatedAt = now;
      }
    }

    order.paymentMethod = method;
    order.paymentStatus = nextPayStatus;
    if (method === PaymentProviderCode.Cod) {
      order.fulfillmentStatus = OrderFulfillmentStatus.Confirmed;
      this.ensureInvoiceForOrder(order);
    }
    order.reservationExpiresAt = new Date(
      Date.now() + db.settings.reservationTtlMinutes * 60 * 1000,
    ).toISOString();
    order.updatedAt = now;

    const existingAttempts = db.payments.filter((p) => p.orderId === order.id).length;
    const attempt: PaymentAttempt = {
      id: `pay-${order.id}-${existingAttempts + 1}`,
      orderId: order.id,
      provider: method,
      attemptStatus:
        method === PaymentProviderCode.Cod
          ? PaymentAttemptStatus.Pending
          : PaymentAttemptStatus.Initiated,
      amountPoisha: order.grandTotalPoisha,
      gatewayPaymentId:
        method === PaymentProviderCode.Cod ? null : `GW-${Date.now()}-${existingAttempts + 1}`,
      trxId: null,
      failureReason: null,
      createdAt: now,
      updatedAt: now,
    };

    db.payments.unshift(attempt);
    mockDbStore.persist();
    return { order, attempt };
  }

  async getPaymentResult(_token: string): Promise<Order | null> {
    // Signed gateway result tokens are only issued by the real backend
    // payment redirect; the local mock gateway resolves payments in-page.
    return null;
  }

  async trackByOrderNumber(
    orderNumber: string,
    phone: string,
  ): Promise<OrderTrackingBundle | null> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const targetNum = orderNumber.trim().toLowerCase();
    const targetPhone = normalizeBdPhone(phone);
    const order = db.orders.find(
      (o) =>
        o.orderNumber.toLowerCase() === targetNum &&
        normalizeBdPhone(o.shippingAddress.phone) === targetPhone,
    );
    if (!order) return null;
    const outlet = db.outlets.find((o) => o.id === order.outletId) ?? db.outlets[0];
    const attempts = db.payments
      .filter((p) => p.orderId === order.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const invoice = db.invoices.find((inv) => inv.orderId === order.id) ?? null;
    const shipment = db.shipments.find((s) => s.orderId === order.id) ?? null;
    return { order, outlet, attempts, invoice, shipment };
  }

  async cancelCustomerOrder(
    orderNumber: string,
    phone: string,
    reason = 'Customer requested cancellation',
  ): Promise<OrderTrackingBundle> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const targetNum = orderNumber.trim().toLowerCase();
    const targetPhone = normalizeBdPhone(phone);
    const order = db.orders.find(
      (o) =>
        o.orderNumber.toLowerCase() === targetNum &&
        normalizeBdPhone(o.shippingAddress.phone) === targetPhone,
    );
    if (!order) {
      throw new Error('Order not found for that order number and mobile number.');
    }
    if (!canCustomerCancelOrder(order.fulfillmentStatus)) {
      throw new Error('This order has already been dispatched and can no longer be cancelled online.');
    }

    const prevStatus = order.fulfillmentStatus;
    assertValidFulfillmentTransition(prevStatus, OrderFulfillmentStatus.Cancelled);

    const now = new Date().toISOString();
    for (const item of order.items) {
      const inv = db.inventory.find(
        (r) => r.variantId === item.variantId && r.outletId === order.outletId,
      );
      if (!inv) continue;
      if (inv.reserved >= item.qty) {
        inv.reserved = Math.max(0, inv.reserved - item.qty);
        inv.updatedAt = now;
      } else if (order.paymentStatus === OrderPaymentStatus.Paid) {
        const before = inv.onHand;
        inv.onHand += item.qty;
        inv.updatedAt = now;
        db.stockMovements.unshift({
          id: `mov-cust-cancel-${order.id}-${item.variantId}-${Date.now()}`,
          variantId: item.variantId,
          outletId: order.outletId,
          beforeOnHand: before,
          delta: item.qty,
          afterOnHand: inv.onHand,
          reason: 'cancel_restock',
          referenceType: 'order',
          referenceId: order.id,
          actorId: 'customer',
          createdAt: now,
        });
      }
    }

    order.fulfillmentStatus = OrderFulfillmentStatus.Cancelled;
    if (
      order.paymentStatus === OrderPaymentStatus.PendingPayment ||
      order.paymentStatus === OrderPaymentStatus.CodPending ||
      order.paymentStatus === OrderPaymentStatus.PaymentFailed
    ) {
      order.paymentStatus = OrderPaymentStatus.Cancelled;
    }

    const cleanReason = reason.trim() || 'Customer requested cancellation';
    order.deliveryNotes = order.deliveryNotes
      ? `${order.deliveryNotes} | Cancelled by customer: ${cleanReason}`
      : `Cancelled by customer: ${cleanReason}`;
    order.updatedAt = now;

    db.auditLogs.unshift({
      id: `audit-cust-cancel-${Date.now()}`,
      actorId: order.customerId ?? 'guest',
      actorRole: Role.Customer,
      outletId: order.outletId,
      action: 'order:customer_cancel',
      entityType: 'order',
      entityId: order.id,
      beforeSummary: prevStatus,
      afterSummary: `${OrderFulfillmentStatus.Cancelled} (${cleanReason})`,
      createdAt: now,
    });
    mockDbStore.persist();

    const outlet = db.outlets.find((o) => o.id === order.outletId) ?? db.outlets[0];
    const attempts = db.payments
      .filter((p) => p.orderId === order.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const invoice = db.invoices.find((inv) => inv.orderId === order.id) ?? null;
    const shipment = db.shipments.find((s) => s.orderId === order.id) ?? null;
    return { order, outlet, attempts, invoice, shipment };
  }

  async issueRefund(
    auth: AuthContext,
    orderId: string,
    amountPoisha: Poisha,
    reason: string,
    restock = true,
  ): Promise<Refund> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');
    assertCan(valid.user, 'order:refund', { outletId: order.outletId });
    OrderRefundSchema.parse({ amountPoisha, reason, restock });
    if (amountPoisha > order.grandTotalPoisha) {
      throw new Error('Refund amount cannot exceed order grand total');
    }
    assertRefundWithinLimit(valid.user.role, amountPoisha);

    const now = new Date().toISOString();
    const refund: Refund = {
      id: `ref-${Date.now()}`,
      creditNoteNumber: `CN-${Date.now().toString().slice(-6)}`,
      orderId,
      amountPoisha,
      reason,
      restockOutletId: restock ? order.outletId : null,
      issuedBy: valid.user.id,
      createdAt: now,
    };

    if (restock) {
      for (const item of order.items) {
        const inv = db.inventory.find(
          (r) => r.variantId === item.variantId && r.outletId === order.outletId,
        );
        if (inv) {
          const before = inv.onHand;
          inv.onHand += item.qty;
          inv.updatedAt = now;
          db.stockMovements.unshift({
            id: `mov-ref-${order.id}-${item.variantId}-${Date.now()}`,
            variantId: item.variantId,
            outletId: order.outletId,
            beforeOnHand: before,
            delta: item.qty,
            afterOnHand: inv.onHand,
            reason: 'return',
            referenceType: 'order',
            referenceId: refund.creditNoteNumber,
            actorId: valid.user.id,
            createdAt: now,
          });
        }
      }
    }

    order.paymentStatus = OrderPaymentStatus.Refunded;
    order.fulfillmentStatus = OrderFulfillmentStatus.Refunded;
    order.updatedAt = now;
    mockReverseLoyalty(db, order);
    (db.refunds ??= []).unshift(refund);
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'order:refund',
      entityType: 'order',
      entityId: orderId,
      beforeSummary: `order=${order.orderNumber}`,
      afterSummary: `${refund.creditNoteNumber} · ${amountPoisha} poisha · restock=${restock} · ${reason}`,
      createdAt: now,
    });
    mockDbStore.persist();
    return refund;
  }

  async listShipments(auth: AuthContext, outletId?: string): Promise<Shipment[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'order:read:outlet');
    const db = mockDbStore.getDb();
    const scopedOrders = scopeByOutlets(valid.user, db.orders, outletId);
    const orderIds = new Set(scopedOrders.map((o) => o.id));
    return db.shipments.filter((s) => orderIds.has(s.orderId));
  }

  async bookCourier(
    auth: AuthContext,
    orderId: string,
    courierPartner: CourierPartner,
  ): Promise<Shipment> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');
    assertCan(valid.user, 'courier:book', { outletId: order.outletId });

    const existing = db.shipments.find((s) => s.orderId === order.id);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const consignmentId = `${courierPartner.toUpperCase()}-${String(50000 + db.shipments.length + 1)}`;
    const shipment: Shipment = {
      id: `ship-${order.id}`,
      orderId: order.id,
      courierPartner,
      consignmentId,
      trackingStatus:
        courierPartner === CourierPartner.SelfPickup ? 'Ready for Pickup' : 'Booked · In Transit',
      codAmountPoisha:
        order.paymentMethod === PaymentProviderCode.Cod &&
        order.paymentStatus !== OrderPaymentStatus.Paid
          ? order.grandTotalPoisha
          : 0,
      codReconciled:
        order.paymentMethod !== PaymentProviderCode.Cod ||
        order.paymentStatus === OrderPaymentStatus.Paid,
      createdAt: now,
    };

    if (
      order.fulfillmentStatus === OrderFulfillmentStatus.Confirmed ||
      order.fulfillmentStatus === OrderFulfillmentStatus.Packed
    ) {
      order.fulfillmentStatus = OrderFulfillmentStatus.Shipped;
      order.updatedAt = now;
    }

    db.shipments.unshift(shipment);
    db.auditLogs.unshift({
      id: `aud-ship-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'courier:book',
      entityType: 'shipment',
      entityId: consignmentId,
      beforeSummary: order.orderNumber,
      afterSummary: `${courierPartner.toUpperCase()} (${consignmentId})`,
      createdAt: now,
    });
    mockDbStore.persist();
    return shipment;
  }

  async reconcileCourierCod(
    auth: AuthContext,
    orderId: string,
  ): Promise<{ order: Order; shipment: Shipment }> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = db.orders.find((o) => o.id === orderId);
    const shipment = db.shipments.find((s) => s.orderId === orderId);
    if (!order || !shipment) {
      throw new Error('Shipment record not found for order');
    }
    assertCan(valid.user, 'payment:collect_cod', { outletId: order.outletId });

    const now = new Date().toISOString();
    const updatedOrder =
      order.paymentStatus === OrderPaymentStatus.CodPending
        ? await this.collectCodPayment(valid, order.id)
        : order;

    if (
      updatedOrder.fulfillmentStatus === OrderFulfillmentStatus.Shipped ||
      updatedOrder.fulfillmentStatus === OrderFulfillmentStatus.Packed
    ) {
      updatedOrder.fulfillmentStatus = OrderFulfillmentStatus.Delivered;
      updatedOrder.updatedAt = now;
    }

    shipment.codReconciled = true;
    shipment.trackingStatus = 'Delivered · COD Reconciled';

    db.auditLogs.unshift({
      id: `aud-rec-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'courier:cod_reconcile',
      entityType: 'shipment',
      entityId: shipment.consignmentId ?? shipment.id,
      beforeSummary: 'codReconciled=false',
      afterSummary: `codReconciled=true · ${shipment.codAmountPoisha} poisha`,
      createdAt: now,
    });
    mockDbStore.persist();
    return { order: updatedOrder, shipment };
  }

  async getInvoice(auth: AuthContext, orderId: string): Promise<Invoice | null> {
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const order = await this.getById(valid, orderId);
    if (!order) return null;
    return db.invoices.find((inv) => inv.orderId === orderId) ?? null;
  }
}

export class MockInventoryRepository implements InventoryRepository {
  async listByOutlet(auth: AuthContext, outletId?: string): Promise<InventoryItem[]> {
    await mockDbStore.simulateNetwork(true);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    if (can(valid.user, 'inventory:read:all') && outletId === 'ALL') {
      return [...db.inventory];
    }
    assertCan(valid.user, 'inventory:read:outlet');
    return scopeByOutlets(valid.user, db.inventory, outletId);
  }

  async listMovements(auth: AuthContext, outletId?: string): Promise<StockMovement[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    if (can(valid.user, 'inventory:read:all') && outletId === 'ALL') {
      return [...db.stockMovements];
    }
    assertCan(valid.user, 'inventory:read:outlet');
    return scopeByOutlets(valid.user, db.stockMovements, outletId);
  }

  async adjust(auth: AuthContext, input: StockAdjustmentInput): Promise<InventoryItem> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'inventory:adjust', { outletId: input.outletId });
    const db = mockDbStore.getDb();
    const row = db.inventory.find(
      (i) => i.variantId === input.variantId && i.outletId === input.outletId,
    );
    if (!row) throw new Error('Inventory record not found');
    const before = row.onHand;
    const next = before + input.delta;
    if (next < row.reserved) {
      throw new Error('Cannot adjust stock below currently reserved quantity');
    }
    row.onHand = next;
    row.updatedAt = new Date().toISOString();
    db.stockMovements.unshift({
      id: `mov-${Date.now()}`,
      variantId: input.variantId,
      outletId: input.outletId,
      beforeOnHand: before,
      delta: input.delta,
      afterOnHand: next,
      reason: input.reason,
      referenceType: 'adjustment',
      referenceId: input.note,
      actorId: valid.user.id,
      createdAt: row.updatedAt,
    });
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: input.outletId,
      action: 'inventory:adjust',
      entityType: 'inventory',
      entityId: `${input.variantId}@${input.outletId}`,
      beforeSummary: `onHand=${before}`,
      afterSummary: `onHand=${next} (${input.reason}: ${input.note})`,
      createdAt: row.updatedAt,
    });
    mockDbStore.persist();
    return { ...row };
  }

  async listTransfers(auth: AuthContext, outletId?: string): Promise<StockTransfer[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'inventory:transfer:request');
    const db = mockDbStore.getDb();
    if (valid.user.role === Role.Admin) {
      if (!outletId || outletId === 'ALL') return [...db.stockTransfers];
      return db.stockTransfers.filter(
        (t) => t.fromOutletId === outletId || t.toOutletId === outletId,
      );
    }
    if (outletId && outletId !== 'ALL') {
      if (!hasOutletAccess(valid.user, outletId)) {
        throw new AuthorizationError(`Forbidden: outlet "${outletId}" is outside user scope`);
      }
      return db.stockTransfers.filter(
        (t) => t.fromOutletId === outletId || t.toOutletId === outletId,
      );
    }
    const allowed = new Set(valid.user.outletIds);
    return db.stockTransfers.filter(
      (t) => allowed.has(t.fromOutletId) || allowed.has(t.toOutletId),
    );
  }

  async requestTransfer(
    auth: AuthContext,
    input: StockTransferCreateInput,
  ): Promise<StockTransfer> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'inventory:transfer:request', { outletId: input.toOutletId });
    const db = mockDbStore.getDb();
    const now = new Date().toISOString();
    const transfer: StockTransfer = {
      id: `trf-${Date.now()}`,
      transferNumber: `TRF-2026-${String(db.stockTransfers.length + 1).padStart(3, '0')}`,
      fromOutletId: input.fromOutletId,
      toOutletId: input.toOutletId,
      status: StockTransferStatus.Requested,
      items: input.items,
      notes: input.notes,
      requestedBy: valid.user.id,
      approvedBy: null,
      receivedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    db.stockTransfers.unshift(transfer);
    mockDbStore.persist();
    return transfer;
  }

  async transitionTransfer(
    auth: AuthContext,
    transferId: string,
    nextStatus: StockTransferStatus,
  ): Promise<StockTransfer> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const trf = db.stockTransfers.find((t) => t.id === transferId);
    if (!trf) throw new Error('Transfer not found');
    const targetOutlet =
      nextStatus === StockTransferStatus.Received ? trf.toOutletId : trf.fromOutletId;
    assertCan(valid.user, 'inventory:transfer:approve', { outletId: targetOutlet });

    const now = new Date().toISOString();
    if (nextStatus === StockTransferStatus.InTransit && trf.status !== StockTransferStatus.InTransit) {
      for (const item of trf.items) {
        const src = db.inventory.find(
          (i) => i.variantId === item.variantId && i.outletId === trf.fromOutletId,
        );
        if (!src || src.onHand - src.reserved < item.qty) {
          throw new Error(`Insufficient stock at ${trf.fromOutletId} to dispatch transfer`);
        }
        const before = src.onHand;
        src.onHand -= item.qty;
        src.updatedAt = now;
        db.stockMovements.unshift({
          id: `mov-trf-out-${Date.now()}-${item.variantId}`,
          variantId: item.variantId,
          outletId: trf.fromOutletId,
          beforeOnHand: before,
          delta: -item.qty,
          afterOnHand: src.onHand,
          reason: 'transfer_out',
          referenceType: 'transfer',
          referenceId: trf.id,
          actorId: valid.user.id,
          createdAt: now,
        });
      }
      trf.approvedBy = valid.user.id;
    }

    if (nextStatus === StockTransferStatus.Received && trf.status === StockTransferStatus.InTransit) {
      for (const item of trf.items) {
        const dest = db.inventory.find(
          (i) => i.variantId === item.variantId && i.outletId === trf.toOutletId,
        );
        if (dest) {
          const before = dest.onHand;
          dest.onHand += item.qty;
          dest.updatedAt = now;
          db.stockMovements.unshift({
            id: `mov-trf-in-${Date.now()}-${item.variantId}`,
            variantId: item.variantId,
            outletId: trf.toOutletId,
            beforeOnHand: before,
            delta: item.qty,
            afterOnHand: dest.onHand,
            reason: 'transfer_in',
            referenceType: 'transfer',
            referenceId: trf.id,
            actorId: valid.user.id,
            createdAt: now,
          });
        }
      }
      trf.receivedBy = valid.user.id;
    }

    trf.status = nextStatus;
    trf.updatedAt = now;
    mockDbStore.persist();
    return trf;
  }
}

export class MockCustomerRepository implements CustomerRepository {
  async list(auth: AuthContext, query?: string): Promise<Customer[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'customer:read');
    let rows = [...mockDbStore.getDb().customers];
    if (query?.trim()) {
      const q = query.trim().toLowerCase();
      rows = rows.filter(
        (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q),
      );
    }
    return rows;
  }

  async findByPhone(auth: AuthContext, phone: string): Promise<Customer | null> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'customer:read');
    return mockDbStore.getDb().customers.find((c) => c.phone === phone.trim()) ?? null;
  }

  async updateProfile(
    auth: AuthContext,
    customerId: string,
    rawPatch: CustomerProfileUpdateInput,
  ): Promise<Customer> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'customer:update');
    const patch = CustomerProfileUpdateSchema.parse(rawPatch);
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Customer not found');
    const prevTags = customer.tags.join(',');
    customer.notes = patch.notes;
    customer.tags = patch.tags;
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: valid.user.outletIds[0] ?? null,
      action: 'customer:update',
      entityType: 'customer',
      entityId: customerId,
      beforeSummary: `tags=[${prevTags}]`,
      afterSummary: `tags=[${patch.tags.join(',')}]`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...customer };
  }

  async setBlocked(
    auth: AuthContext,
    customerId: string,
    isBlocked: boolean,
    reason: string | null,
  ): Promise<Customer> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'customer:block');
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Customer not found');
    const prev = customer.isBlocked;
    customer.isBlocked = isBlocked;
    customer.blockReason = reason;
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: valid.user.outletIds[0] ?? null,
      action: 'customer:block',
      entityType: 'customer',
      entityId: customerId,
      beforeSummary: `isBlocked=${prev}`,
      afterSummary: `isBlocked=${isBlocked} (${reason ?? 'none'})`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...customer };
  }

  async listAddresses(auth: AuthContext): Promise<CustomerAddress[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    if (!customer) return [];
    return db.addresses
      .filter((a) => a.customerId === customer.id)
      .map((a) => ({ ...a }));
  }

  async createAddress(
    auth: AuthContext,
    input: CustomerAddressInput,
  ): Promise<CustomerAddress> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    if (!customer) throw new Error('Customer profile not found');
    if (!input.streetLine?.trim()) throw new Error('Street address is required');
    const next: CustomerAddress = {
      id: `addr-${Date.now()}`,
      customerId: customer.id,
      label: input.label?.trim() || 'Home',
      division: input.division,
      district: input.district,
      upazila: input.upazila,
      streetLine: input.streetLine.trim(),
      isDefault:
        input.isDefault ??
        !db.addresses.some((a) => a.customerId === customer.id),
    };
    db.addresses.push(next);
    mockDbStore.persist();
    return { ...next };
  }

  async deleteAddress(auth: AuthContext, addressId: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    const idx = db.addresses.findIndex(
      (a) =>
        a.id === addressId &&
        (customer ? a.customerId === customer.id : true),
    );
    if (idx === -1) throw new Error('Address not found');
    db.addresses.splice(idx, 1);
    mockDbStore.persist();
  }

  async getLoyalty(auth: AuthContext): Promise<LoyaltyAccount> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    if (!customer) return { points: 0, entries: [] };
    const entries = (db.loyaltyLedger ?? [])
      .filter((entry) => entry.customerId === customer.id)
      .map((entry) => ({ ...entry }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return {
      points: entries.reduce((sum, entry) => sum + entry.points, 0),
      entries,
    };
  }
}

export class MockSettingsRepository implements SettingsRepository {
  async listOutlets(): Promise<Outlet[]> {
    await mockDbStore.simulateNetwork(false);
    return [...mockDbStore.getDb().outlets];
  }

  async listDeliveryZones(): Promise<DeliveryZone[]> {
    await mockDbStore.simulateNetwork(false);
    return [...mockDbStore.getDb().deliveryZones];
  }

  async getPlatformSettings(): Promise<PlatformSettings> {
    await mockDbStore.simulateNetwork(false);
    return { ...mockDbStore.getDb().settings };
  }

  async updatePlatformSettings(
    auth: AuthContext,
    rawPatch: PlatformSettingsPatchInput,
  ): Promise<PlatformSettings> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:payments:manage');
    const patch = PlatformSettingsPatchSchema.parse(rawPatch);
    const db = mockDbStore.getDb();
    const prev = `VAT=${db.settings.vatRatePercent}%, COD=${db.settings.codFailBlockThreshold}`;
    db.settings = { ...db.settings, ...patch };
    db.auditLogs.unshift({
      id: `aud-set-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: null,
      action: 'settings:update',
      entityType: 'settings',
      entityId: 'global',
      beforeSummary: prev,
      afterSummary: `VAT=${db.settings.vatRatePercent}%, COD=${db.settings.codFailBlockThreshold}`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...db.settings };
  }

  async createOutlet(auth: AuthContext, rawInput: OutletCreateInput): Promise<Outlet> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:outlets:manage');
    const input = OutletCreateSchema.parse(rawInput);
    const db = mockDbStore.getDb();
    const now = new Date().toISOString();
    const outlet: Outlet = {
      id: `out-${input.code.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`,
      ...input,
      isActive: true,
    };
    db.outlets.push(outlet);
    // Initialize zero-stock inventory rows for existing variants at new outlet
    for (const v of db.variants) {
      db.inventory.push({
        variantId: v.id,
        outletId: outlet.id,
        onHand: 0,
        reserved: 0,
        reorderLevel: 3,
        updatedAt: now,
      });
    }
    db.auditLogs.unshift({
      id: `aud-out-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: outlet.id,
      action: 'settings:outlets:create',
      entityType: 'outlet',
      entityId: outlet.id,
      beforeSummary: null,
      afterSummary: `${outlet.code} · ${outlet.nameEn}`,
      createdAt: now,
    });
    mockDbStore.persist();
    return { ...outlet };
  }

  async toggleOutletActive(
    auth: AuthContext,
    outletId: string,
    isActive: boolean,
  ): Promise<Outlet> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:outlets:manage');
    const db = mockDbStore.getDb();
    const outlet = db.outlets.find((o) => o.id === outletId);
    if (!outlet) throw new Error('Outlet not found');
    const prev = outlet.isActive;
    outlet.isActive = isActive;
    db.auditLogs.unshift({
      id: `aud-out-tog-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId,
      action: 'settings:outlets:toggle',
      entityType: 'outlet',
      entityId: outletId,
      beforeSummary: `isActive=${prev}`,
      afterSummary: `isActive=${isActive}`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...outlet };
  }

  async listCoupons(auth: AuthContext): Promise<Coupon[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: coupons management requires manager or admin');
    }
    return mockDbStore.getDb().coupons.map((c) => ({ ...c }));
  }

  async createCoupon(auth: AuthContext, input: CouponCreateInput): Promise<Coupon> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: coupons management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 3) throw new Error('Coupon code must be at least 3 letters/numbers');
    if (db.coupons.some((c) => c.code.toUpperCase() === code)) {
      throw new Error(`Coupon "${code}" already exists`);
    }
    if (!Number.isFinite(input.discountValue) || input.discountValue <= 0) {
      throw new Error('Enter a positive discount value');
    }
    if (input.discountType === 'percent' && input.discountValue > 90) {
      throw new Error('Percentage discount cannot exceed 90%');
    }
    const next: Coupon = {
      id: `cpn-${Date.now()}`,
      code,
      discountType: input.discountType,
      discountValue:
        input.discountType === 'percent'
          ? Math.round(input.discountValue)
          : Math.round(input.discountValue),
      minCartPoisha: Math.max(0, Math.round(input.minCartPoisha)),
      categoryId: null,
      maxUses: 500,
      usedCount: 0,
      expiresAt: input.expiresAt,
      isActive: true,
    };
    db.coupons.unshift(next);
    mockDbStore.persist();
    return { ...next };
  }

  async setCouponActive(
    auth: AuthContext,
    couponId: string,
    isActive: boolean,
  ): Promise<Coupon> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: coupons management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const target = db.coupons.find((c) => c.id === couponId);
    if (!target) throw new Error('Coupon not found');
    target.isActive = isActive;
    mockDbStore.persist();
    return { ...target };
  }

  async deleteCoupon(auth: AuthContext, couponId: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: coupons management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const idx = db.coupons.findIndex((c) => c.id === couponId);
    if (idx === -1) throw new Error('Coupon not found');
    db.coupons.splice(idx, 1);
    mockDbStore.persist();
  }

  async listCampaignsAdmin(): Promise<Campaign[]> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    return [...db.campaigns].sort(
      (a, b) => b.displayPriority - a.displayPriority || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async getCampaign(campaignId: string): Promise<Campaign> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const c = db.campaigns.find((x) => x.id === campaignId);
    if (!c) throw new Error('Campaign not found');
    return { ...c };
  }

  async createCampaign(auth: AuthContext, input: CampaignCreateInput): Promise<Campaign> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: campaign management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const now = new Date().toISOString();
    const campaign: Campaign = {
      id: `cmp-${Date.now().toString().slice(-6)}`,
      nameEn: input.nameEn,
      nameBn: input.nameBn ?? input.nameEn,
      descriptionEn: input.descriptionEn ?? null,
      descriptionBn: input.descriptionBn ?? null,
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
      createdAt: now,
      updatedAt: now,
    };
    db.campaigns.push(campaign);
    mockDbStore.persist();
    return { ...campaign };
  }

  async updateCampaign(
    auth: AuthContext,
    campaignId: string,
    patch: Partial<CampaignCreateInput>,
  ): Promise<Campaign> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: campaign management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const idx = db.campaigns.findIndex((c) => c.id === campaignId);
    if (idx === -1) throw new Error('Campaign not found');
    const updated = { ...db.campaigns[idx], ...patch, updatedAt: new Date().toISOString() };
    db.campaigns[idx] = updated;
    mockDbStore.persist();
    return { ...updated };
  }

  async setCampaignStatus(
    auth: AuthContext,
    campaignId: string,
    status: Campaign['status'],
  ): Promise<Campaign> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: campaign management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const idx = db.campaigns.findIndex((c) => c.id === campaignId);
    if (idx === -1) throw new Error('Campaign not found');
    const updated = { ...db.campaigns[idx], status, updatedAt: new Date().toISOString() };
    db.campaigns[idx] = updated;
    mockDbStore.persist();
    return { ...updated };
  }

  async deleteCampaign(auth: AuthContext, campaignId: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    if (valid.user.role !== Role.Admin && valid.user.role !== Role.Manager) {
      throw new AuthorizationError('Forbidden: campaign management requires manager or admin');
    }
    const db = mockDbStore.getDb();
    const idx = db.campaigns.findIndex((c) => c.id === campaignId);
    if (idx === -1) throw new Error('Campaign not found');
    db.campaigns.splice(idx, 1);
    mockDbStore.persist();
  }

  async listActiveStorefrontCampaigns(): Promise<Campaign[]> {
    await mockDbStore.simulateNetwork(false);
    const now = new Date().toISOString();
    const db = mockDbStore.getDb();
    return db.campaigns
      .filter(
        (c) =>
          c.status === 'published' &&
          c.startDate <= now &&
          c.endDate >= now,
      )
      .sort(
        (a, b) => b.displayPriority - a.displayPriority || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }

  async updateDeliveryZone(
    auth: AuthContext,
    zoneId: string,
    patch: { feePoisha: Poisha; freeAbovePoisha: Poisha | null },
  ): Promise<DeliveryZone> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:payments:manage');
    const db = mockDbStore.getDb();
    const zone = db.deliveryZones.find((z) => z.id === zoneId);
    if (!zone) throw new Error('Delivery zone not found');
    const prevFee = zone.feePoisha;
    zone.feePoisha = patch.feePoisha;
    zone.freeAbovePoisha = patch.freeAbovePoisha;
    db.auditLogs.unshift({
      id: `aud-zone-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: null,
      action: 'settings:delivery_zone:update',
      entityType: 'delivery_zone',
      entityId: zone.code,
      beforeSummary: `fee=${prevFee}`,
      afterSummary: `fee=${zone.feePoisha}, freeAbove=${zone.freeAbovePoisha ?? 'none'}`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...zone };
  }

  async listStaff(auth: AuthContext): Promise<User[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:users:manage');
    return mockDbStore.getDb().users.filter((u) => u.role !== Role.Customer);
  }

  async createStaff(auth: AuthContext, rawInput: StaffUserInput): Promise<User> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:users:manage');
    const input = StaffUserSchema.parse(rawInput);
    const db = mockDbStore.getDb();
    if (db.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
      throw new Error('Staff email already exists');
    }
    const now = new Date().toISOString();
    const user: User = {
      id: `u-staff-${Date.now()}`,
      email: input.email,
      phone: input.phone,
      name: input.name,
      role: input.role,
      outletIds: input.outletIds,
      isActive: true,
      createdAt: now,
    };
    db.users.push(user);
    db.credentials.push({
      userId: user.id,
      email: user.email,
      password: 'password123',
      role: user.role,
      label: `${user.name} (${user.role})`,
      outletSummary: user.outletIds.join(', '),
    });
    db.auditLogs.unshift({
      id: `aud-usr-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: user.outletIds[0] ?? null,
      action: 'settings:users:create',
      entityType: 'user',
      entityId: user.id,
      beforeSummary: null,
      afterSummary: `${user.email} · role=${user.role}`,
      createdAt: now,
    });
    mockDbStore.persist();
    return { ...user };
  }

  async updateStaff(
    auth: AuthContext,
    userId: string,
    patch: { role?: Role; outletIds?: string[]; isActive?: boolean },
  ): Promise<User> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'settings:users:manage');
    const db = mockDbStore.getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('User not found');
    const prev = `role=${user.role}, active=${user.isActive}`;
    if (patch.role !== undefined) user.role = patch.role;
    if (patch.outletIds !== undefined) user.outletIds = patch.outletIds;
    if (patch.isActive !== undefined) user.isActive = patch.isActive;
    db.auditLogs.unshift({
      id: `aud-usr-upd-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: user.outletIds[0] ?? null,
      action: 'settings:users:update',
      entityType: 'user',
      entityId: user.id,
      beforeSummary: prev,
      afterSummary: `role=${user.role}, active=${user.isActive}, outlets=${user.outletIds.join(',')}`,
      createdAt: new Date().toISOString(),
    });
    mockDbStore.persist();
    return { ...user };
  }

  async listAuditLogs(auth: AuthContext): Promise<AuditLog[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'audit:read');
    return [...mockDbStore.getDb().auditLogs];
  }
}

export class MockWishlistRepository implements WishlistRepository {
  async list(auth: AuthContext): Promise<WishlistItem[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const rows = (db.wishlists ?? []).filter((w: any) => w.userId === valid.user.id);
    return rows.map((w: any) => ({ id: w.id, productId: w.productId, createdAt: w.createdAt }));
  }
  async add(auth: AuthContext, productId: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    if (!db.wishlists) db.wishlists = [];
    const exists = db.wishlists.find((w: any) => w.userId === valid.user.id && w.productId === productId);
    if (!exists) {
      (db.wishlists as any[]).unshift({
        id: `wl-${Date.now()}`,
        userId: valid.user.id,
        productId,
        createdAt: new Date().toISOString(),
      });
      mockDbStore.persist();
    }
  }
  async remove(auth: AuthContext, productId: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    if (!db.wishlists) db.wishlists = [];
    const idx = db.wishlists.findIndex(
      (w: any) => w.userId === valid.user.id && w.productId === productId,
    );
    if (idx !== -1) {
      db.wishlists.splice(idx, 1);
      mockDbStore.persist();
    }
  }
}

const CONTACT_DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

export class MockContactRepository implements ContactRepository {
  private ensureMessages() {
    const db = mockDbStore.getDb();
    if (!Array.isArray(db.contactMessages)) db.contactMessages = [];
    return db.contactMessages;
  }

  private decorate(row: ContactMessage): ContactMessage {
    const db = mockDbStore.getDb();
    const outlet = row.branchId ? db.outlets.find((o) => o.id === row.branchId) : null;
    const assignee = row.assignedTo ? db.users.find((u) => u.id === row.assignedTo) : null;
    return {
      ...row,
      branchNameEn: outlet?.nameEn ?? null,
      branchNameBn: outlet?.nameBn ?? null,
      assignedToName: assignee?.name ?? null,
    };
  }

  private assertAccess(user: AuthContext['user'], row: ContactMessage): void {
    if (user.role === Role.Admin) return;
    const inScope = Boolean(row.branchId && user.outletIds.includes(row.branchId));
    if (!inScope && row.assignedTo !== user.id) {
      throw new AuthorizationError(
        'You do not have access to contact messages outside your assigned branch',
      );
    }
  }

  async submit(input: ContactMessageSubmitInput): Promise<ContactMessageSubmitResult> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const messages = this.ensureMessages();
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const subject = input.subject.trim();
    const message = input.message.trim();
    const phone = normalizeBdPhone(input.phone);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('A valid email address is required');
    }
    if (!/^01[3-9]\d{8}$/.test(phone)) {
      throw new Error('Phone must be a valid Bangladesh mobile number (01XXXXXXXXX)');
    }
    let branchId: string | null = null;
    if (input.branchId) {
      const outlet = db.outlets.find((o) => o.id === input.branchId && o.isActive);
      if (!outlet) throw new Error('Selected branch does not exist or is inactive');
      branchId = outlet.id;
    }
    const now = Date.now();
    const duplicate = messages.find(
      (m) =>
        m.email.toLowerCase() === email &&
        m.message.trim() === message &&
        now - Date.parse(m.createdAt) < CONTACT_DUPLICATE_WINDOW_MS,
    );
    if (duplicate) {
      throw new Error(
        'This message was already submitted a moment ago. Please wait a few minutes before sending it again.',
      );
    }
    const createdAt = new Date().toISOString();
    const row: ContactMessage = {
      id: `msg-${Math.random().toString(36).slice(2, 10)}`,
      name,
      email,
      phone,
      subject,
      message,
      branchId,
      status: 'NEW',
      assignedTo: null,
      adminNotes: null,
      createdAt,
      updatedAt: createdAt,
    };
    messages.unshift(row);
    mockDbStore.persist();
    return { id: row.id, status: row.status, subject: row.subject, createdAt };
  }

  async listAdmin(
    auth: AuthContext,
    filters: ContactMessageAdminFilters = {},
  ): Promise<ContactMessageListResult> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const db = mockDbStore.getDb();
    const rows = this.ensureMessages();

    // Branch scope first (RBAC), independent of the user's other filters.
    let scopedRows: ContactMessage[];
    const requestedBranch = filters.branchId?.trim();
    if (valid.user.role === Role.Admin) {
      if (requestedBranch && requestedBranch !== 'ALL') {
        scopedRows =
          requestedBranch === 'UNASSIGNED' || requestedBranch === 'NONE'
            ? rows.filter((m) => !m.branchId)
            : rows.filter((m) => m.branchId === requestedBranch);
      } else {
        scopedRows = [...rows];
      }
    } else {
      if (requestedBranch && requestedBranch !== 'ALL') {
        if (
          requestedBranch === 'UNASSIGNED' ||
          requestedBranch === 'NONE' ||
          !valid.user.outletIds.includes(requestedBranch)
        ) {
          throw new AuthorizationError(
            'You can only view contact messages for your assigned branches',
          );
        }
        scopedRows = rows.filter((m) => m.branchId === requestedBranch);
      } else {
        scopedRows = rows.filter(
          (m) =>
            (m.branchId !== null && valid.user.outletIds.includes(m.branchId)) ||
            m.assignedTo === valid.user.id,
        );
      }
    }

    const status = filters.status && filters.status !== 'ALL' ? filters.status : undefined;
    const term = filters.query?.trim().toLowerCase();
    const fromMs = filters.from ? Date.parse(filters.from) : NaN;
    const toMs = filters.to ? Date.parse(filters.to) : NaN;
    const toIsDateOnly = Boolean(filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to.trim()));
    const toUpper = Number.isNaN(toMs) ? NaN : toIsDateOnly ? toMs + 24 * 60 * 60 * 1000 : toMs;

    const filtered = scopedRows
      .filter((m) => (status ? m.status === status : true))
      .filter((m) => {
        if (!filters.assignedTo) return true;
        if (filters.assignedTo === 'UNASSIGNED') return !m.assignedTo;
        return m.assignedTo === filters.assignedTo;
      })
      .filter((m) => {
        if (!term) return true;
        return [m.name, m.email, m.phone ?? '', m.subject]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .filter((m) => {
        const created = Date.parse(m.createdAt);
        if (!Number.isNaN(fromMs) && created < fromMs) return false;
        if (!Number.isNaN(toUpper)) {
          if (toIsDateOnly ? created >= toUpper : created > toUpper) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));

    const pageSize = Math.min(100, Math.max(1, Math.round(filters.pageSize ?? 20)));
    const total = filtered.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
    const page = Math.min(Math.max(1, Math.round(filters.page ?? 1)), Math.max(1, totalPages));
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize).map((m) => this.decorate(m));
    const summary = {
      total: scopedRows.length,
      new: scopedRows.filter((m) => m.status === 'NEW').length,
      inProgress: scopedRows.filter((m) => m.status === 'IN_PROGRESS').length,
      resolved: scopedRows.filter((m) => m.status === 'RESOLVED').length,
      closed: scopedRows.filter((m) => m.status === 'CLOSED').length,
    };
    void db;
    return { items, total, page, pageSize, totalPages, summary };
  }

  private findMessage(id: string): ContactMessage {
    const row = this.ensureMessages().find((m) => m.id === id);
    if (!row) throw new Error('Contact message not found');
    return row;
  }

  async getById(auth: AuthContext, id: string): Promise<ContactMessage> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const row = this.findMessage(id);
    this.assertAccess(valid.user, row);
    return this.decorate(row);
  }

  async updateStatus(
    auth: AuthContext,
    id: string,
    status: ContactMessageStatus,
  ): Promise<ContactMessage> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const row = this.findMessage(id);
    this.assertAccess(valid.user, row);
    row.status = status;
    row.updatedAt = new Date().toISOString();
    mockDbStore.persist();
    return this.decorate(row);
  }

  async assign(
    auth: AuthContext,
    id: string,
    assignedTo: string | null,
  ): Promise<ContactMessage> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:assign');
    const row = this.findMessage(id);
    this.assertAccess(valid.user, row);
    const db = mockDbStore.getDb();
    if (assignedTo !== null) {
      const target = db.users.find((u) => u.id === assignedTo && u.isActive && u.role !== Role.Customer);
      if (!target) throw new Error('Assignee must be an active staff member');
      const targetOutlets = target.outletIds ?? [];
      if (row.branchId && !targetOutlets.includes(row.branchId)) {
        throw new Error('Assignee does not have access to the branch this message belongs to');
      }
      if (valid.user.role !== Role.Admin) {
        const sharesScope = targetOutlets.some((outletId) => valid.user.outletIds.includes(outletId));
        if (!sharesScope) throw new Error('Assignee must belong to your branch scope');
      }
      row.assignedTo = target.id;
    } else {
      row.assignedTo = null;
    }
    row.updatedAt = new Date().toISOString();
    mockDbStore.persist();
    return this.decorate(row);
  }

  async updateNotes(auth: AuthContext, id: string, adminNotes: string): Promise<ContactMessage> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const row = this.findMessage(id);
    this.assertAccess(valid.user, row);
    row.adminNotes = adminNotes.trim().length > 0 ? adminNotes.trim() : null;
    row.updatedAt = new Date().toISOString();
    mockDbStore.persist();
    return this.decorate(row);
  }

  async listAssignees(auth: AuthContext): Promise<ContactAssignee[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const db = mockDbStore.getDb();
    return db.users
      .filter((u) => u.isActive && u.role !== Role.Customer)
      .filter((u) => {
        if (valid.user.role === Role.Admin) return true;
        const outlets = u.outletIds ?? [];
        return outlets.some((outletId) => valid.user.outletIds.includes(outletId));
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        outletIds: u.outletIds ?? [],
      }));
  }
}

export class MockCartRepository implements CartRepository {
  async validate(input: CartValidateInput): Promise<CartValidateResult> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    let subtotalPoisha = 0;
    const items = input.items.map((line) => {
      const variant = db.variants.find((v) => v.sku === line.sku);
      const product = variant ? db.products.find((p) => p.id === variant.productId) : null;
      const price = variant?.priceOverridePoisha ?? product?.discountPricePoisha ?? product?.basePricePoisha ?? 0;
      const lineTotal = price * line.quantity;
      subtotalPoisha += lineTotal;
      return {
        productId: product?.id ?? '',
        variantId: variant?.id ?? '',
        sku: line.sku,
        productNameEn: product?.nameEn ?? line.sku,
        color: variant?.colorName ?? '',
        size: variant?.size ?? '',
        quantity: line.quantity,
        unitPricePoisha: price,
        lineTotalPoisha: lineTotal,
      };
    });
    const coupon = input.couponCode
      ? db.coupons.find((c) => c.code.toUpperCase() === input.couponCode?.toUpperCase())
      : null;
    let discountPoisha = 0;
    if (coupon) {
      discountPoisha =
        coupon.discountType === 'percent'
          ? Math.round((subtotalPoisha * coupon.discountValue) / 100)
          : coupon.discountValue;
      discountPoisha = Math.min(discountPoisha, subtotalPoisha);
    }
    const taxable = subtotalPoisha - discountPoisha;
    const vatPoisha = Math.round((taxable * db.settings.vatRatePercent) / 100);
    const zone = input.deliveryZoneId
      ? db.deliveryZones.find((z) => z.id === input.deliveryZoneId)
      : db.deliveryZones[0];
    const deliveryFeePoisha =
      zone && zone.freeAbovePoisha !== null && taxable >= zone.freeAbovePoisha
        ? 0
        : zone?.feePoisha ?? 0;
    const grandTotalPoisha = taxable + vatPoisha + deliveryFeePoisha;
    return {
      outletId: input.outletId,
      items,
      subtotalPoisha,
      discountPoisha,
      vatPoisha,
      deliveryFeePoisha,
      grandTotalPoisha,
      couponCode: coupon?.code ?? null,
    };
  }
}

/* ------------------------------ Social Inbox ------------------------------ */

function socialTruncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function socialPreviewUrl(slug: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3001';
  return `${origin}/products/${slug}`;
}

function formatSocialTaka(poisha: number): string {
  return `৳${Math.round(poisha / 100).toLocaleString('en-US')}`;
}

export class MockSocialInboxRepository implements SocialInboxRepository {
  private ensure() {
    const db = mockDbStore.getDb();
    if (!Array.isArray(db.socialAccounts)) db.socialAccounts = [];
    if (!Array.isArray(db.socialConversations)) db.socialConversations = [];
    if (!Array.isArray(db.socialMessages)) db.socialMessages = [];
    if (!Array.isArray(db.socialNotes)) db.socialNotes = [];
    if (!Array.isArray(db.socialTemplates)) db.socialTemplates = [];
    return db;
  }

  private isAwaitingReply(row: SocialConversation): boolean {
    if (row.status === 'RESOLVED') return false;
    if (!row.lastReplyAt || !row.lastMessageAt) return true;
    return Date.parse(row.lastMessageAt) > Date.parse(row.lastReplyAt);
  }

  private decorateConversation(row: SocialConversation): SocialConversation {
    const db = this.ensure();
    const assignee = row.assignedTo ? db.users.find((u) => u.id === row.assignedTo) : null;
    const account = row.accountId ? db.socialAccounts.find((a) => a.id === row.accountId) : null;
    // Author names are resolved dynamically so staff renames stay in sync.
    for (const message of db.socialMessages.filter((m) => m.conversationId === row.id)) {
      if (message.authorId) {
        const author = db.users.find((u) => u.id === message.authorId);
        if (author) message.authorName = author.name;
      }
    }
    for (const note of db.socialNotes.filter((n) => n.conversationId === row.id)) {
      const author = db.users.find((u) => u.id === note.authorId);
      if (author) note.authorName = author.name;
    }
    return {
      ...row,
      assignedToName: assignee?.name ?? row.assignedToName ?? null,
      accountName: account?.name ?? row.accountName ?? null,
      awaitingReply: this.isAwaitingReply(row),
    };
  }

  private decorateTemplate(row: SocialCannedReply): SocialCannedReply {
    const db = this.ensure();
    const author = row.createdBy ? db.users.find((u) => u.id === row.createdBy) : null;
    return {
      ...row,
      createdByName: author?.name ?? row.createdByName ?? null,
    };
  }

  private findTemplate(id: string): SocialCannedReply {
    const row = this.ensure().socialTemplates.find((tpl) => tpl.id === id);
    if (!row) throw new Error('Template not found');
    return row;
  }

  private findConversation(id: string): SocialConversation {
    const row = this.ensure().socialConversations.find((c) => c.id === id);
    if (!row) throw new Error('Conversation not found');
    return row;
  }

  private buildStatus(): SocialStatus {
    const db = this.ensure();
    const connected = (platform: string) =>
      db.socialAccounts.find((a) => a.platform === platform && a.status === 'CONNECTED') ?? null;
    const fb = connected('FACEBOOK_PAGE');
    const ig = connected('INSTAGRAM');
    const wa = connected('WHATSAPP');
    const channels: SocialChannelStatus[] = [
      {
        channel: 'FACEBOOK_COMMENT',
        label: SOCIAL_CHANNEL_LABELS.FACEBOOK_COMMENT,
        configured: Boolean(fb),
        accountName: fb?.name ?? null,
        missing: fb ? [] : ['META_PAGE_ID', 'META_PAGE_ACCESS_TOKEN'],
      },
      {
        channel: 'MESSENGER',
        label: SOCIAL_CHANNEL_LABELS.MESSENGER,
        configured: Boolean(fb),
        accountName: fb?.name ?? null,
        missing: fb ? [] : ['META_PAGE_ID', 'META_PAGE_ACCESS_TOKEN'],
      },
      {
        channel: 'INSTAGRAM_COMMENT',
        label: SOCIAL_CHANNEL_LABELS.INSTAGRAM_COMMENT,
        configured: Boolean(ig),
        accountName: ig?.name ?? null,
        missing: ig ? [] : ['META_IG_BUSINESS_ACCOUNT_ID', 'META_PAGE_ACCESS_TOKEN'],
      },
      {
        channel: 'INSTAGRAM_DM',
        label: SOCIAL_CHANNEL_LABELS.INSTAGRAM_DM,
        configured: Boolean(ig),
        accountName: ig?.name ?? null,
        missing: ig ? [] : ['META_IG_BUSINESS_ACCOUNT_ID', 'META_PAGE_ACCESS_TOKEN'],
      },
      {
        channel: 'WHATSAPP',
        label: SOCIAL_CHANNEL_LABELS.WHATSAPP,
        configured: Boolean(wa),
        accountName: wa?.name ?? null,
        missing: wa ? [] : ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'],
      },
    ];
    return {
      metaConfigured: channels.some((c) => c.configured),
      webhookConfigured: true,
      mockMode: true,
      channels,
      webhookMissing: [],
    };
  }

  async getStatus(auth: AuthContext): Promise<SocialStatus> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    return this.buildStatus();
  }

  async listAccounts(auth: AuthContext): Promise<SocialAccount[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    return [...this.ensure().socialAccounts];
  }

  async syncAccounts(
    auth: AuthContext,
  ): Promise<{ accounts: SocialAccount[]; status: SocialStatus }> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'social:manage');
    const db = this.ensure();
    const now = new Date().toISOString();
    for (const account of db.socialAccounts) {
      account.status = 'CONNECTED';
      account.updatedAt = now;
    }
    mockDbStore.persist();
    return { accounts: [...db.socialAccounts], status: this.buildStatus() };
  }

  async listConversations(
    auth: AuthContext,
    filters: SocialConversationFilters = {},
  ): Promise<SocialListResult> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const db = this.ensure();
    const all = db.socialConversations;
    const term = filters.query?.trim().toLowerCase();
    const assignedTo = filters.assignedTo?.trim();
    const effectiveAssignee =
      assignedTo && assignedTo.toUpperCase() === 'ME' ? valid.user.id : assignedTo;

    const items = all
      .filter((c) => (filters.channel ? c.channel === filters.channel : true))
      .filter((c) => (filters.status ? c.status === filters.status : true))
      .filter((c) => {
        if (!effectiveAssignee) return true;
        if (effectiveAssignee === 'UNASSIGNED') return !c.assignedTo;
        return c.assignedTo === effectiveAssignee;
      })
      .filter((c) => {
        if (!term) return true;
        return [
          c.customerName,
          c.subject,
          c.message,
          c.lastMessagePreview ?? '',
          c.customerHandle ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .filter((c) => (filters.awaitingReply ? this.isAwaitingReply(c) : true))
      .sort((a, b) => {
        const aTime = Date.parse(a.lastMessageAt ?? a.updatedAt);
        const bTime = Date.parse(b.lastMessageAt ?? b.updatedAt);
        return bTime - aTime || b.id.localeCompare(a.id);
      })
      .map((c) => this.decorateConversation(c));

    return {
      items,
      total: items.length,
      summary: {
        total: all.length,
        new: all.filter((c) => c.status === 'NEW').length,
        inProgress: all.filter((c) => c.status === 'IN_PROGRESS').length,
        resolved: all.filter((c) => c.status === 'RESOLVED').length,
        unassigned: all.filter((c) => !c.assignedTo).length,
        awaitingReply: all.filter((c) => this.isAwaitingReply(c)).length,
      },
    };
  }

  async getConversation(auth: AuthContext, id: string): Promise<SocialConversationDetail> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const db = this.ensure();
    const conversation = this.decorateConversation(this.findConversation(id));
    const messages = db.socialMessages
      .filter((m) => m.conversationId === id)
      .sort(
        (a, b) =>
          Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
      )
      .map((m) => ({ ...m }));
    const notes = db.socialNotes
      .filter((n) => n.conversationId === id)
      .sort(
        (a, b) =>
          Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
      )
      .map((n) => ({
        ...n,
        authorName:
          db.users.find((u) => u.id === n.authorId)?.name ?? n.authorName ?? null,
      }));
    return { conversation, messages, notes };
  }

  async createConversation(
    auth: AuthContext,
    input: SocialCreateConversationInput,
  ): Promise<SocialConversation> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const channel = input.channel;
    if (!(SOCIAL_CHANNELS as readonly string[]).includes(channel)) {
      throw new Error('Unsupported social channel');
    }
    const customerName = input.customerName.trim();
    const subject = input.subject.trim();
    const message = input.message.trim();
    if (customerName.length < 2) throw new Error('Customer name must be at least 2 characters');
    if (subject.length < 2) throw new Error('Subject must be at least 2 characters');
    if (!message) throw new Error('Message is required');
    const postUrl = input.postUrl?.trim() || null;
    if (postUrl && !/^https:\/\/\S+$/i.test(postUrl)) {
      throw new Error('Post link must be a valid https:// URL');
    }
    const db = this.ensure();
    const now = new Date().toISOString();
    const id = `conv-${Math.random().toString(36).slice(2, 10)}`;
    const conversation: SocialConversation = {
      id,
      channel,
      customerName,
      subject,
      message,
      postUrl,
      status: 'NEW',
      assignedTo: null,
      assignedToName: null,
      accountId: null,
      accountName: null,
      externalThreadId: null,
      externalUserId: null,
      customerHandle: null,
      source: 'MANUAL',
      lastMessageAt: now,
      lastMessagePreview: socialTruncate(message, 180),
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: now,
      updatedAt: now,
    };
    db.socialConversations.push(conversation);
    db.socialMessages.push({
      id: `smsg-${Math.random().toString(36).slice(2, 10)}`,
      conversationId: id,
      direction: 'INBOUND',
      senderName: customerName,
      senderExternalId: null,
      body: message,
      attachmentUrl: null,
      externalId: null,
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: now,
    });
    mockDbStore.persist();
    return this.decorateConversation(conversation);
  }

  async updateConversation(
    auth: AuthContext,
    id: string,
    patch: SocialUpdateConversationInput,
  ): Promise<SocialConversation> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const row = this.findConversation(id);
    const hasStatus = patch.status !== undefined;
    const hasAssignee = patch.assignedTo !== undefined;
    if (!hasStatus && !hasAssignee) {
      throw new Error('Provide status and/or assignedTo to update');
    }
    if (hasStatus) {
      const status = patch.status as SocialConversationStatus;
      if (!['NEW', 'IN_PROGRESS', 'RESOLVED'].includes(status)) {
        throw new Error('Invalid conversation status');
      }
    }
    if (hasAssignee) {
      assertCan(valid.user, 'contact:assign');
      const raw = typeof patch.assignedTo === 'string' ? patch.assignedTo.trim() : '';
      if (!raw) {
        row.assignedTo = null;
        row.assignedToName = null;
      } else {
        const db = this.ensure();
        const target = db.users.find(
          (u) => u.id === raw && u.isActive && u.role !== Role.Customer,
        );
        if (!target) throw new Error('Assignee must be an active staff member');
        if (valid.user.role !== Role.Admin && target.id !== valid.user.id) {
          const sharesScope = (target.outletIds ?? []).some((outletId) =>
            valid.user.outletIds.includes(outletId),
          );
          if (!sharesScope) throw new Error('Assignee must share one of your outlets');
        }
        row.assignedTo = target.id;
      }
    }
    if (hasStatus) row.status = patch.status as SocialConversationStatus;
    row.updatedAt = new Date().toISOString();
    mockDbStore.persist();
    return this.decorateConversation(row);
  }

  async addNote(auth: AuthContext, id: string, note: string): Promise<SocialNote> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const trimmed = note.trim();
    if (!trimmed) throw new Error('Note is required');
    this.findConversation(id);
    const db = this.ensure();
    const row: SocialNote = {
      id: `snote-${Math.random().toString(36).slice(2, 10)}`,
      conversationId: id,
      authorId: valid.user.id,
      authorName: valid.user.name,
      note: trimmed,
      createdAt: new Date().toISOString(),
    };
    db.socialNotes.push(row);
    mockDbStore.persist();
    return row;
  }

  async reply(
    auth: AuthContext,
    id: string,
    message: string,
    options: { logOnly?: boolean } = {},
  ): Promise<SocialReplyResult> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const trimmed = message.trim();
    if (!trimmed) throw new Error('Reply message is required');
    const row = this.findConversation(id);
    const isExternal = row.source === 'META_WEBHOOK' && Boolean(row.externalThreadId);
    const simulated = isExternal && !options.logOnly;
    if (
      simulated &&
      !(META_CONNECTED_SOCIAL_CHANNELS as readonly string[]).includes(row.channel)
    ) {
      throw new Error(
        'Replies are not supported for this channel yet. Copy the reply and send it on the platform.',
      );
    }
    const db = this.ensure();
    const now = new Date().toISOString();
    const outbound: SocialMessage = {
      id: `smsg-${Math.random().toString(36).slice(2, 10)}`,
      conversationId: id,
      direction: 'OUTBOUND',
      senderName: null,
      senderExternalId: null,
      body: trimmed,
      attachmentUrl: null,
      externalId: null,
      providerMessageId: simulated ? `mock-out-${Math.random().toString(36).slice(2, 10)}` : null,
      status: simulated ? 'SENT' : 'LOGGED',
      errorMessage: null,
      authorId: valid.user.id,
      authorName: valid.user.name,
      createdAt: now,
    };
    db.socialMessages.push(outbound);
    if (row.status === 'NEW' || row.status === 'RESOLVED') row.status = 'IN_PROGRESS';
    row.lastReplyAt = now;
    row.lastMessageAt = now;
    row.lastMessagePreview = socialTruncate(trimmed, 180);
    row.updatedAt = now;
    mockDbStore.persist();
    return {
      delivery: simulated ? 'meta' : 'manual',
      message: outbound,
      conversation: this.decorateConversation(row),
    };
  }

  async retryMessage(
    auth: AuthContext,
    conversationId: string,
    messageId: string,
  ): Promise<SocialReplyResult> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const db = this.ensure();
    const conversation = this.findConversation(conversationId);
    const message = db.socialMessages.find(
      (m) => m.id === messageId && m.conversationId === conversationId,
    );
    if (!message) throw new Error('Message not found');
    if (message.direction !== 'OUTBOUND') {
      throw new Error('Only outbound messages can be retried');
    }
    if (message.status !== 'FAILED') {
      throw new Error('Only failed messages can be retried');
    }
    const isExternal =
      conversation.source === 'META_WEBHOOK' && Boolean(conversation.externalThreadId);
    if (
      !isExternal ||
      !(META_CONNECTED_SOCIAL_CHANNELS as readonly string[]).includes(conversation.channel)
    ) {
      throw new Error(
        'Replies are not supported for this channel yet. Copy the reply and send it on the platform.',
      );
    }
    const now = new Date().toISOString();
    message.status = 'SENT';
    message.providerMessageId = `mock-out-${Math.random().toString(36).slice(2, 10)}`;
    message.errorMessage = null;
    if (message.authorId) {
      const author = db.users.find((u) => u.id === message.authorId);
      if (author) message.authorName = author.name;
    }
    if (conversation.status === 'NEW' || conversation.status === 'RESOLVED') {
      conversation.status = 'IN_PROGRESS';
    }
    conversation.lastReplyAt = now;
    conversation.lastMessageAt = now;
    conversation.lastMessagePreview = socialTruncate(message.body, 180);
    conversation.updatedAt = now;
    mockDbStore.persist();
    return {
      delivery: 'meta',
      message: { ...message },
      conversation: this.decorateConversation(conversation),
    };
  }

  async listTemplates(auth: AuthContext): Promise<SocialCannedReply[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    return [...this.ensure().socialTemplates]
      .sort(
        (a, b) =>
          a.title.toLowerCase().localeCompare(b.title.toLowerCase()) ||
          a.createdAt.localeCompare(b.createdAt),
      )
      .map((tpl) => this.decorateTemplate(tpl));
  }

  async createTemplate(
    auth: AuthContext,
    input: SocialCannedReplyInput,
  ): Promise<SocialCannedReply> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const title = input.title.trim();
    const body = input.body.trim();
    if (!title) throw new Error('Template title is required');
    if (title.length > 80) throw new Error('Template title must be 80 characters or fewer');
    if (!body) throw new Error('Template message is required');
    if (body.length > 2000) throw new Error('Template message must be 2000 characters or fewer');
    const now = new Date().toISOString();
    const row: SocialCannedReply = {
      id: `stpl-${Math.random().toString(36).slice(2, 10)}`,
      title,
      body,
      createdBy: valid.user.id,
      createdByName: valid.user.name,
      createdAt: now,
      updatedAt: now,
    };
    this.ensure().socialTemplates.push(row);
    mockDbStore.persist();
    return this.decorateTemplate(row);
  }

  async updateTemplate(
    auth: AuthContext,
    id: string,
    patch: Partial<SocialCannedReplyInput>,
  ): Promise<SocialCannedReply> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const row = this.findTemplate(id);
    const hasTitle = patch.title !== undefined;
    const hasBody = patch.body !== undefined;
    if (!hasTitle && !hasBody) throw new Error('Provide title and/or body to update');
    if (hasTitle) {
      const title = (patch.title ?? '').trim();
      if (!title) throw new Error('Template title is required');
      if (title.length > 80) throw new Error('Template title must be 80 characters or fewer');
      row.title = title;
    }
    if (hasBody) {
      const body = (patch.body ?? '').trim();
      if (!body) throw new Error('Template message is required');
      if (body.length > 2000) throw new Error('Template message must be 2000 characters or fewer');
      row.body = body;
    }
    row.updatedAt = new Date().toISOString();
    mockDbStore.persist();
    return this.decorateTemplate(row);
  }

  async deleteTemplate(auth: AuthContext, id: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:update');
    const db = this.ensure();
    const index = db.socialTemplates.findIndex((tpl) => tpl.id === id);
    if (index < 0) throw new Error('Template not found');
    db.socialTemplates.splice(index, 1);
    mockDbStore.persist();
  }

  async searchProducts(
    auth: AuthContext,
    query: string,
    options: { locale?: 'en' | 'bn'; limit?: number; channel?: SocialChannel } = {},
  ): Promise<SocialProductMatch[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'contact:read');
    const term = query.trim().toLowerCase();
    if (term.length < 2) throw new Error('Search query must be at least 2 characters');
    const db = this.ensure();
    const limit = Math.min(20, Math.max(1, options.limit ?? 6));
    const locale = options.locale === 'bn' ? 'bn' : 'en';

    const productMatches = db.products.filter((product) => {
      if (!product.isPublished) return false;
      const variants = db.variants.filter((v) => v.productId === product.id);
      return [
        product.nameEn,
        product.nameBn,
        product.slug,
        product.brand ?? '',
        product.fabric ?? '',
        ...(product.tags ?? []),
        ...variants.map((v) => v.sku),
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });

    return productMatches.slice(0, limit).map((product) => {
      const variants = db.variants
        .filter((v) => v.productId === product.id)
        .map((variant) => {
          const availableByOutlet: Record<string, number> = {};
          let totalAvailable = 0;
          for (const row of db.inventory.filter((i) => i.variantId === variant.id)) {
            const available = Math.max(0, row.onHand - row.reserved);
            availableByOutlet[row.outletId] = available;
            totalAvailable += available;
          }
          return {
            id: variant.id,
            sku: variant.sku,
            color: variant.colorName,
            size: variant.size,
            pricePoisha:
              variant.priceOverridePoisha ?? product.discountPricePoisha ?? product.basePricePoisha,
            availableByOutlet,
            totalAvailable,
          };
        });
      const totalAvailable = variants.reduce((sum, v) => sum + v.totalAvailable, 0);
      const sizes = Array.from(new Set(variants.map((v) => v.size).filter(Boolean)));
      const colors = Array.from(new Set(variants.map((v) => v.color).filter(Boolean)));
      const pricePoisha = product.discountPricePoisha ?? product.basePricePoisha;
      const productUrl = socialPreviewUrl(product.slug);
      const displayName = locale === 'bn' ? product.nameBn : product.nameEn;
      const suggestedReply =
        locale === 'bn'
          ? totalAvailable > 0
            ? `জি, ${displayName} স্টকে আছে${sizes.length ? ` (সাইজ: ${sizes.join(', ')})` : ''}। দাম ${formatSocialTaka(pricePoisha)}। অর্ডার করতে ভিজিট করুন: ${productUrl}`
            : `${displayName} এই মুহূর্তে স্টকে নেই। অন্য পণ্য দেখতে ভিজিট করুন: ${productUrl}`
          : totalAvailable > 0
            ? `Yes! ${displayName} is available${sizes.length ? ` in ${sizes.join(', ')}` : ''}. Price: ${formatSocialTaka(pricePoisha)}. Order here: ${productUrl}`
            : `Thanks for asking about ${displayName}. It is currently out of stock. You can browse other products here: ${productUrl}`;
      return {
        id: product.id,
        slug: product.slug,
        nameEn: product.nameEn,
        nameBn: product.nameBn,
        pricePoisha,
        brand: product.brand ?? null,
        fabric: product.fabric ?? null,
        imageUrl: null,
        productUrl,
        totalAvailable,
        sizes,
        colors,
        variants,
        suggestedReply,
      };
    });
  }
}

export class MockReviewRepository implements ReviewRepository {
  private ensure(db: MockDb) {
    if (!Array.isArray(db.reviews)) db.reviews = [];
    return db.reviews;
  }

  private enrich(db: MockDb, review: Review): Review {
    const product = db.products.find((p) => p.id === review.productId);
    return {
      ...review,
      photoUrls: [...(review.photoUrls ?? [])],
      productName: review.productName ?? product?.nameEn,
      productNameBn: review.productNameBn ?? product?.nameBn,
    };
  }

  async listApproved(productId?: string): Promise<Review[]> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    return this.ensure(db)
      .filter((r) => r.isApproved && (!productId || r.productId === productId))
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.enrich(db, r));
  }

  async listAdmin(auth: AuthContext, filters: ReviewAdminFilters = {}): Promise<Review[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'reviews:moderate');
    const db = mockDbStore.getDb();
    return this.ensure(db)
      .filter((r) => {
        if (filters.status === 'pending' && r.isApproved) return false;
        if (filters.status === 'approved' && !r.isApproved) return false;
        if (filters.productId && r.productId !== filters.productId) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.enrich(db, r));
  }

  async create(auth: AuthContext, input: CreateReviewInput): Promise<Review> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const reviews = this.ensure(db);
    const product = db.products.find((p) => p.id === input.productId);
    if (!product) throw new Error('Product not found');
    const rating = Math.round(Number(input.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new Error('Rating must be between 1 and 5.');
    }
    const comment = String(input.comment ?? '').trim();
    if (comment.length < 2) throw new Error('Please write a short review.');
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    const customerId = customer?.id ?? valid.user.id;
    if (reviews.some((r) => r.productId === input.productId && r.customerId === customerId)) {
      throw new Error('You have already reviewed this product.');
    }
    const verifiedPurchase = db.orders.some(
      (order) =>
        order.customerId === customerId &&
        (order.paymentStatus === OrderPaymentStatus.Paid ||
          order.fulfillmentStatus === OrderFulfillmentStatus.Delivered) &&
        order.items.some(
          (item) =>
            db.variants.find((v) => v.id === item.variantId)?.productId === input.productId,
        ),
    );
    const now = new Date().toISOString();
    const review: Review = {
      id: `rev-${Date.now()}`,
      productId: input.productId,
      productName: product.nameEn,
      productNameBn: product.nameBn,
      customerId,
      customerName:
        input.customerName?.trim() || customer?.name || valid.user.name || 'Verified Buyer',
      rating,
      comment,
      photoUrls: Array.isArray(input.photoUrls) ? input.photoUrls.slice(0, 6) : [],
      isApproved: true,
      verifiedPurchase,
      createdAt: now,
    };
    reviews.unshift(review);
    mockDbStore.persist();
    return this.enrich(db, review);
  }

  async setApproval(auth: AuthContext, id: string, isApproved: boolean): Promise<Review> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'reviews:moderate');
    const db = mockDbStore.getDb();
    const review = this.ensure(db).find((r) => r.id === id);
    if (!review) throw new Error('Review not found');
    review.isApproved = isApproved;
    mockDbStore.persist();
    return this.enrich(db, review);
  }

  async reply(auth: AuthContext, id: string, reply: string): Promise<Review> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'reviews:moderate');
    const trimmed = String(reply ?? '').trim();
    if (!trimmed) throw new Error('Reply cannot be empty');
    const db = mockDbStore.getDb();
    const review = this.ensure(db).find((r) => r.id === id);
    if (!review) throw new Error('Review not found');
    review.sellerReply = trimmed;
    mockDbStore.persist();
    return this.enrich(db, review);
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'reviews:moderate');
    const db = mockDbStore.getDb();
    const reviews = this.ensure(db);
    const idx = reviews.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Review not found');
    reviews.splice(idx, 1);
    mockDbStore.persist();
  }
}

export class MockReturnRepository implements ReturnRepository {
  private ensure(db: MockDb) {
    if (!Array.isArray(db.returnRequests)) db.returnRequests = [];
    return db.returnRequests;
  }

  private enrich(db: MockDb, row: ReturnRequest): ReturnRequest {
    const order = db.orders.find((o) => o.id === row.orderId);
    const customer = db.customers.find((c) => c.id === row.customerId);
    return {
      ...row,
      orderNumber: order?.orderNumber ?? row.orderNumber,
      customerName: customer?.name ?? row.customerName,
    };
  }

  async list(auth: AuthContext): Promise<ReturnRequest[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const rows = this.ensure(db);
    let scoped: ReturnRequest[];
    if (valid.user.role === Role.Customer) {
      const customer = db.customers.find((c) => c.userId === valid.user.id);
      const ids = [customer?.id, valid.user.id].filter(Boolean);
      scoped = rows.filter((r) => ids.includes(r.customerId));
    } else if (valid.user.role === Role.Admin) {
      scoped = rows.slice();
    } else {
      const allowedOutlets = new Set(valid.user.outletIds ?? []);
      scoped = rows.filter((r) => {
        const order = db.orders.find((o) => o.id === r.orderId);
        return order ? allowedOutlets.has(order.outletId) : false;
      });
    }
    return scoped
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.enrich(db, r));
  }

  async create(auth: AuthContext, input: CreateReturnRequestInput): Promise<ReturnRequest> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const rows = this.ensure(db);
    const order = db.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error('Order not found');
    const customer = db.customers.find((c) => c.userId === valid.user.id);
    const ownerIds = [customer?.id, valid.user.id].filter(Boolean);
    if (!ownerIds.includes(order.customerId)) {
      throw new Error('You can only request a return or exchange for your own orders');
    }
    if (order.fulfillmentStatus !== OrderFulfillmentStatus.Delivered) {
      throw new Error('Only delivered orders are eligible for return or exchange');
    }
    const reason = String(input.reason ?? '').trim();
    if (reason.length < 3) throw new Error('Please describe the reason in a little more detail.');
    if (
      rows.some(
        (r) => r.orderId === order.id && ACTIVE_RETURN_STATUSES.includes(r.status),
      )
    ) {
      throw new Error('An active return or exchange request already exists for this order');
    }
    const type = input.requestType === 'EXCHANGE' ? 'EXCHANGE' : 'RETURN';
    const now = new Date().toISOString();
    const next: ReturnRequest = {
      id: `ret-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: customer?.id ?? valid.user.id,
      customerName: customer?.name ?? valid.user.name,
      type,
      reason,
      status: 'REQUESTED',
      createdAt: now,
      updatedAt: now,
    };
    rows.unshift(next);
    db.auditLogs.unshift({
      id: `aud-ret-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order.outletId,
      action: 'RETURN_REQUESTED',
      entityType: 'return_request',
      entityId: next.id,
      beforeSummary: null,
      afterSummary: `${type} for ${order.orderNumber}`,
      createdAt: now,
    });
    mockDbStore.persist();
    return this.enrich(db, next);
  }

  async updateStatus(
    auth: AuthContext,
    id: string,
    status: ReturnRequestStatus,
    adminNotes?: string,
  ): Promise<ReturnRequest> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    const db = mockDbStore.getDb();
    const rows = this.ensure(db);
    const row = rows.find((r) => r.id === id);
    if (!row) throw new Error('Return request not found');
    const order = db.orders.find((o) => o.id === row.orderId);
    assertCan(valid.user, 'order:update:status', {
      outletId: order?.outletId ?? '',
    });
    if (!(RETURN_REQUEST_STATUSES as readonly string[]).includes(status)) {
      throw new Error('Invalid return status');
    }
    const current = row.status;
    if (!isReturnTransitionAllowed(row.type, current, status)) {
      throw new Error(
        `Cannot transition ${row.type.toLowerCase()} request from ${current} to ${status}`,
      );
    }
    const now = new Date().toISOString();
    row.status = status;
    if (adminNotes !== undefined) {
      row.adminNotes = String(adminNotes).trim() || undefined;
    }
    row.updatedAt = now;
    db.auditLogs.unshift({
      id: `aud-ret-${Date.now()}`,
      actorId: valid.user.id,
      actorRole: valid.user.role,
      outletId: order?.outletId ?? null,
      action: 'RETURN_STATUS_UPDATE',
      entityType: 'return_request',
      entityId: row.id,
      beforeSummary: current,
      afterSummary: status,
      createdAt: now,
    });
    mockDbStore.persist();
    return this.enrich(db, row);
  }
}

export class MockNewsletterRepository implements NewsletterRepository {
  private ensure(db: MockDb) {
    if (!Array.isArray(db.newsletterSubscribers)) db.newsletterSubscribers = [];
    return db.newsletterSubscribers;
  }

  async subscribe(email: string): Promise<NewsletterSubscribeResult> {
    await mockDbStore.simulateNetwork(false);
    const db = mockDbStore.getDb();
    const list = this.ensure(db);
    const normalized = String(email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
      throw new Error('Please enter a valid email address.');
    }
    const existing = list.find((row) => row.email === normalized);
    if (existing) {
      return { subscriber: { ...existing }, alreadySubscribed: true };
    }
    const subscriber: NewsletterSubscriber = {
      id: `sub-${Date.now()}`,
      email: normalized,
      createdAt: new Date().toISOString(),
    };
    list.push(subscriber);
    mockDbStore.persist();
    return { subscriber: { ...subscriber }, alreadySubscribed: false };
  }

  async listAdmin(auth: AuthContext): Promise<NewsletterSubscriber[]> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'coupons:write');
    const db = mockDbStore.getDb();
    return this.ensure(db)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((row) => ({ ...row }));
  }

  async removeAdmin(auth: AuthContext, id: string): Promise<void> {
    await mockDbStore.simulateNetwork(false);
    const valid = assertValidSession(auth);
    assertCan(valid.user, 'coupons:write');
    const db = mockDbStore.getDb();
    const list = this.ensure(db);
    const idx = list.findIndex((row) => row.id === id);
    if (idx === -1) throw new Error('Subscriber not found');
    list.splice(idx, 1);
    mockDbStore.persist();
  }
}
