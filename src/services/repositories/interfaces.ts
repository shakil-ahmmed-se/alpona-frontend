/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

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
  CourierPartner,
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
  NewsletterSubscribeResult,
  NewsletterSubscriber,
  Order,
  OrderChannel,
  OrderFulfillmentStatus,
  Outlet,
  PaymentAttempt,
  PaymentProviderCode,
  Poisha,
  Product,
  ProductImage,
  Refund,
  ReturnRequest,
  ReturnRequestStatus,
  Review,
  Role,
  Shipment,
  SocialAccount,
  SocialCannedReply,
  SocialCannedReplyInput,
  SocialChannel,
  SocialConversation,
  SocialConversationDetail,
  SocialConversationFilters,
  SocialCreateConversationInput,
  SocialListResult,
  SocialNote,
  SocialProductMatch,
  SocialReplyResult,
  SocialStatus,
  SocialUpdateConversationInput,
  StockMovement,
  StockTransfer,
  StockTransferStatus,
  User,
  Variant,
  WishlistItem,
} from '../../shared/types/domain';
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
} from '../../shared/schemas/domain';
import type { SimulatedGatewayOutcome } from '../../features/payments/stateMachine';
import type { ProductStockInfo } from '../../features/catalog/searchAndStock';

export interface ProductFilterParams {
  categorySlug?: string;
  color?: string;
  size?: string;
  inStockOnly?: boolean;
  discountedOnly?: boolean;
  minPricePoisha?: number;
  maxPricePoisha?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular';
  query?: string;
  page?: number;
  pageSize?: number;
}

export interface ProductDetailAggregate {
  product: Product;
  category: Category;
  images: ProductImage[];
  variants: Variant[];
  inventory: InventoryItem[];
}

export interface PlatformSettings {
  vatRatePercent: number;
  maxQtyPerVariantPerOrder: number;
  codFailBlockThreshold: number;
  reservationTtlMinutes: number;
  mockLatencyMsMin: number;
  mockLatencyMsMax: number;
  failureInjectionRate: number;
}

export interface ProductListResult {
  items: Product[];
  total: number;
  fuzzyMatched?: boolean;
  stockByProduct?: Record<string, ProductStockInfo>;
}

export interface ProductRepository {
  list(params: ProductFilterParams): Promise<ProductListResult>;
  getBySlug(slug: string): Promise<ProductDetailAggregate | null>;
  getBatch(ids: string[]): Promise<ProductDetailAggregate[]>;
  listCategories(): Promise<Category[]>;
  listCatalogIndex(): Promise<{ products: Product[]; variants: Variant[] }>;
  create(auth: AuthContext, input: Omit<Product, 'id' | 'createdAt'>): Promise<Product>;
  createWithVariants(
    auth: AuthContext,
    input: ProductCreateWithVariantsInput,
  ): Promise<ProductDetailAggregate>;
  update(auth: AuthContext, id: string, patch: Partial<Product>): Promise<Product>;
}

export interface OrderFilterParams {
  outletId?: string;
  fulfillmentStatus?: OrderFulfillmentStatus;
  channel?: OrderChannel;
  query?: string;
}

export interface OrderTrackingBundle {
  order: Order;
  outlet: Outlet;
  attempts: PaymentAttempt[];
  invoice: Invoice | null;
  shipment: Shipment | null;
}

export interface OrderRepository {
  list(auth: AuthContext, filters?: OrderFilterParams): Promise<Order[]>;
  getById(auth: AuthContext, orderId: string): Promise<Order | null>;
  getOrderBundle(auth: AuthContext, orderId: string): Promise<OrderTrackingBundle | null>;
  createCheckoutOrder(
    input: CheckoutInput,
    staffAuth?: AuthContext,
  ): Promise<{ order: Order; initialAttempt: PaymentAttempt | null }>;
  createStaffOrder(
    auth: AuthContext,
    input: StaffQuickOrderInput,
  ): Promise<OrderTrackingBundle>;
  collectCodPayment(auth: AuthContext, orderId: string): Promise<Order>;
  transitionStatus(
    auth: AuthContext,
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
  ): Promise<Order>;
  verifyPayment(
    orderId: string,
    attemptId: string,
    outcome?: SimulatedGatewayOutcome,
  ): Promise<{ order: Order; attempt: PaymentAttempt }>;
  retryPayment(
    orderId: string,
    nextPaymentMethod?: PaymentProviderCode,
  ): Promise<{ order: Order; attempt: PaymentAttempt | null }>;
  /**
   * Public exchange of the signed, short-lived gateway result token (from the
   * `/checkout?payment=success&resultToken=...` redirect) for the paid order.
   * Returns `null` when the token is missing/expired or the order is not paid.
   */
  getPaymentResult(token: string): Promise<Order | null>;
  trackByOrderNumber(orderNumber: string, phone: string): Promise<OrderTrackingBundle | null>;
  cancelCustomerOrder(
    orderNumber: string,
    phone: string,
    reason?: string,
  ): Promise<OrderTrackingBundle>;
  issueRefund(
    auth: AuthContext,
    orderId: string,
    amountPoisha: Poisha,
    reason: string,
    restock?: boolean,
  ): Promise<Refund>;
  listShipments(auth: AuthContext, outletId?: string): Promise<Shipment[]>;
  bookCourier(
    auth: AuthContext,
    orderId: string,
    courierPartner: CourierPartner,
  ): Promise<Shipment>;
  reconcileCourierCod(
    auth: AuthContext,
    orderId: string,
  ): Promise<{ order: Order; shipment: Shipment }>;
  getInvoice(auth: AuthContext, orderId: string): Promise<Invoice | null>;
}

export interface InventoryRepository {
  listByOutlet(auth: AuthContext, outletId?: string): Promise<InventoryItem[]>;
  listMovements(auth: AuthContext, outletId?: string): Promise<StockMovement[]>;
  adjust(auth: AuthContext, input: StockAdjustmentInput): Promise<InventoryItem>;
  listTransfers(auth: AuthContext, outletId?: string): Promise<StockTransfer[]>;
  requestTransfer(auth: AuthContext, input: StockTransferCreateInput): Promise<StockTransfer>;
  transitionTransfer(
    auth: AuthContext,
    transferId: string,
    nextStatus: StockTransferStatus,
  ): Promise<StockTransfer>;
}

export interface CustomerRepository {
  list(auth: AuthContext, query?: string): Promise<Customer[]>;
  findByPhone(auth: AuthContext, phone: string): Promise<Customer | null>;
  updateProfile(
    auth: AuthContext,
    customerId: string,
    patch: CustomerProfileUpdateInput,
  ): Promise<Customer>;
  setBlocked(
    auth: AuthContext,
    customerId: string,
    isBlocked: boolean,
    reason: string | null,
  ): Promise<Customer>;
  listAddresses(auth: AuthContext): Promise<CustomerAddress[]>;
  createAddress(
    auth: AuthContext,
    input: CustomerAddressInput,
  ): Promise<CustomerAddress>;
  deleteAddress(auth: AuthContext, addressId: string): Promise<void>;
  /** Loyalty ledger for the signed-in customer (GET /loyalty/me). */
  getLoyalty(auth: AuthContext): Promise<LoyaltyAccount>;
}

export interface ReviewAdminFilters {
  /** 'pending' (hidden/unapproved), 'approved', or undefined for all. */
  status?: 'pending' | 'approved' | 'all';
  productId?: string;
}

export interface ReviewRepository {
  /** Public storefront list: approved reviews only. */
  listApproved(productId?: string): Promise<Review[]>;
  /** Staff moderation list (requires `reviews:moderate`). */
  listAdmin(auth: AuthContext, filters?: ReviewAdminFilters): Promise<Review[]>;
  create(auth: AuthContext, input: CreateReviewInput): Promise<Review>;
  setApproval(auth: AuthContext, id: string, isApproved: boolean): Promise<Review>;
  reply(auth: AuthContext, id: string, reply: string): Promise<Review>;
  remove(auth: AuthContext, id: string): Promise<void>;
}

export interface ReturnRepository {
  /** Customers receive their own requests; staff receive outlet-scoped queues. */
  list(auth: AuthContext): Promise<ReturnRequest[]>;
  create(auth: AuthContext, input: CreateReturnRequestInput): Promise<ReturnRequest>;
  updateStatus(
    auth: AuthContext,
    id: string,
    status: ReturnRequestStatus,
    adminNotes?: string,
  ): Promise<ReturnRequest>;
}

export interface NewsletterRepository {
  /** Public subscribe; `alreadySubscribed` is true for repeat subscribers. */
  subscribe(email: string): Promise<NewsletterSubscribeResult>;
  listAdmin(auth: AuthContext): Promise<NewsletterSubscriber[]>;
  removeAdmin(auth: AuthContext, id: string): Promise<void>;
}

export interface CustomerAddressInput {
  label: string;
  division: string;
  district: string;
  upazila: string;
  streetLine: string;
  phone?: string;
  isDefault?: boolean;
}

export interface SettingsRepository {
  listOutlets(): Promise<Outlet[]>;
  listDeliveryZones(): Promise<DeliveryZone[]>;
  getPlatformSettings(): Promise<PlatformSettings>;
  updatePlatformSettings(
    auth: AuthContext,
    patch: PlatformSettingsPatchInput,
  ): Promise<PlatformSettings>;
  createOutlet(auth: AuthContext, input: OutletCreateInput): Promise<Outlet>;
  toggleOutletActive(auth: AuthContext, outletId: string, isActive: boolean): Promise<Outlet>;
  updateDeliveryZone(
    auth: AuthContext,
    zoneId: string,
    patch: { feePoisha: Poisha; freeAbovePoisha: Poisha | null },
  ): Promise<DeliveryZone>;
  listStaff(auth: AuthContext): Promise<User[]>;
  createStaff(auth: AuthContext, input: StaffUserInput): Promise<User>;
  updateStaff(
    auth: AuthContext,
    userId: string,
    patch: { role?: Role; outletIds?: string[]; isActive?: boolean },
  ): Promise<User>;
  listAuditLogs(auth: AuthContext): Promise<AuditLog[]>;
  listCoupons(auth: AuthContext): Promise<Coupon[]>;
  createCoupon(auth: AuthContext, input: CouponCreateInput): Promise<Coupon>;
  setCouponActive(auth: AuthContext, couponId: string, isActive: boolean): Promise<Coupon>;
  deleteCoupon(auth: AuthContext, couponId: string): Promise<void>;

  /* Promotional campaigns */
  listCampaignsAdmin(): Promise<Campaign[]>;
  getCampaign(campaignId: string): Promise<Campaign>;
  createCampaign(auth: AuthContext, input: CampaignCreateInput): Promise<Campaign>;
  updateCampaign(auth: AuthContext, campaignId: string, patch: Partial<CampaignCreateInput>): Promise<Campaign>;
  setCampaignStatus(auth: AuthContext, campaignId: string, status: Campaign['status']): Promise<Campaign>;
  deleteCampaign(auth: AuthContext, campaignId: string): Promise<void>;
  listActiveStorefrontCampaigns(): Promise<Campaign[]>;
}

export interface CouponCreateInput {
  code: string;
  discountType: 'percent' | 'fixed_poisha';
  /** Percent points for `percent`, or poisha for `fixed_poisha`. */
  discountValue: number;
  minCartPoisha: Poisha;
  expiresAt: string;
}

export interface OtpSendResult {
  phone: string;
  expiresInSeconds: number;
  /** Only returned outside production by the API/local mock; never in production. */
  devOtp?: string;
}

export interface AuthRepository {
  login(email: string, password: string): Promise<AuthContext>;
  register(name: string, email: string, password: string, phone?: string): Promise<AuthContext>;
  /** Requests a phone OTP; the real API returns `devOtp` only in non-production. */
  sendOtp(phone: string): Promise<OtpSendResult>;
  /** Verifies the OTP and starts a customer session. */
  verifyOtp(phone: string, code: string): Promise<AuthContext>;
  /** URL that begins the server-side Google OAuth flow, or null in mock mode. */
  getGoogleLoginUrl(): string | null;
  /** Exchanges the one-time code from the Google callback for a session. */
  loginWithGoogleCode(code: string): Promise<AuthContext>;
  /** URL that begins the server-side Facebook OAuth flow, or null in mock mode. */
  getFacebookLoginUrl(): string | null;
  /** Exchanges the one-time code from the Facebook callback for a session. */
  loginWithFacebookCode(code: string): Promise<AuthContext>;
  getSession(): Promise<AuthContext | null>;
  logout(): Promise<void>;
}

export interface WishlistRepository {
  list(auth: AuthContext): Promise<WishlistItem[]>;
  add(auth: AuthContext, productId: string): Promise<void>;
  remove(auth: AuthContext, productId: string): Promise<void>;
}

export interface CartValidateInput {
  outletId: string;
  items: { sku: string; quantity: number }[];
  couponCode?: string | null;
  deliveryZoneId?: string | null;
}

export interface CartValidateResult {
  outletId: string;
  items: {
    productId: string;
    variantId: string;
    sku: string;
    productNameEn: string;
    color: string;
    size: string;
    quantity: number;
    unitPricePoisha: number;
    lineTotalPoisha: number;
  }[];
  subtotalPoisha: number;
  discountPoisha: number;
  vatPoisha: number;
  deliveryFeePoisha: number;
  grandTotalPoisha: number;
  couponCode: string | null;
}

export interface CartRepository {
  validate(input: CartValidateInput): Promise<CartValidateResult>;
}

/**
 * Customer contact inbox. `submit` is public (used by the storefront contact
 * page); every other method requires an authenticated staff session and is
 * additionally branch-scoped on the backend.
 */
export interface ContactRepository {
  submit(input: ContactMessageSubmitInput): Promise<ContactMessageSubmitResult>;
  listAdmin(
    auth: AuthContext,
    filters?: ContactMessageAdminFilters,
  ): Promise<ContactMessageListResult>;
  getById(auth: AuthContext, id: string): Promise<ContactMessage>;
  updateStatus(
    auth: AuthContext,
    id: string,
    status: ContactMessageStatus,
  ): Promise<ContactMessage>;
  assign(auth: AuthContext, id: string, assignedTo: string | null): Promise<ContactMessage>;
  updateNotes(auth: AuthContext, id: string, adminNotes: string): Promise<ContactMessage>;
  listAssignees(auth: AuthContext): Promise<ContactAssignee[]>;
}

/**
 * Social Inbox repository. Backed by the NestJS `social-inbox` module in API
 * mode (Meta webhook ingestion + Graph API replies) and by seeded in-memory
 * data in mock mode (manual mode only: no platform sync). Conversation queues,
 * notes and product lookup require `contact:read`; replies and status changes
 * require `contact:update`; assignment requires `contact:assign`; account sync
 * requires `social:manage`.
 */
export interface SocialInboxRepository {
  getStatus(auth: AuthContext): Promise<SocialStatus>;
  listAccounts(auth: AuthContext): Promise<SocialAccount[]>;
  syncAccounts(auth: AuthContext): Promise<{ accounts: SocialAccount[]; status: SocialStatus }>;
  listConversations(
    auth: AuthContext,
    filters?: SocialConversationFilters,
  ): Promise<SocialListResult>;
  getConversation(auth: AuthContext, id: string): Promise<SocialConversationDetail>;
  createConversation(
    auth: AuthContext,
    input: SocialCreateConversationInput,
  ): Promise<SocialConversation>;
  updateConversation(
    auth: AuthContext,
    id: string,
    patch: SocialUpdateConversationInput,
  ): Promise<SocialConversation>;
  addNote(auth: AuthContext, id: string, note: string): Promise<SocialNote>;
  reply(
    auth: AuthContext,
    id: string,
    message: string,
    options?: { logOnly?: boolean },
  ): Promise<SocialReplyResult>;
  retryMessage(
    auth: AuthContext,
    conversationId: string,
    messageId: string,
  ): Promise<SocialReplyResult>;
  listTemplates(auth: AuthContext): Promise<SocialCannedReply[]>;
  createTemplate(
    auth: AuthContext,
    input: SocialCannedReplyInput,
  ): Promise<SocialCannedReply>;
  updateTemplate(
    auth: AuthContext,
    id: string,
    patch: Partial<SocialCannedReplyInput>,
  ): Promise<SocialCannedReply>;
  deleteTemplate(auth: AuthContext, id: string): Promise<void>;
  searchProducts(
    auth: AuthContext,
    query: string,
    options?: { locale?: 'en' | 'bn'; limit?: number; channel?: SocialChannel },
  ): Promise<SocialProductMatch[]>;
}
