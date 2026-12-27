/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum Role {
  Customer = 'customer',
  Sales = 'sales',
  Manager = 'manager',
  Admin = 'admin',
}

export enum OrderChannel {
  Web = 'web',
  Pos = 'pos',
  Facebook = 'facebook',
  Whatsapp = 'whatsapp',
  Instagram = 'instagram',
  Phone = 'phone',
}

export enum DeliveryMethod {
  HomeDelivery = 'home_delivery',
  OutletPickup = 'outlet_pickup',
}

export enum PaymentProviderCode {
  Bkash = 'bkash',
  SslCommerz = 'sslcommerz',
  Cod = 'cod',
}

export enum OrderPaymentStatus {
  PendingPayment = 'PENDING_PAYMENT',
  CodPending = 'COD_PENDING',
  Paid = 'PAID',
  PaymentFailed = 'PAYMENT_FAILED',
  Cancelled = 'CANCELLED',
  Expired = 'EXPIRED',
  Refunded = 'REFUNDED',
}

export enum PaymentAttemptStatus {
  Initiated = 'INITIATED',
  Pending = 'PENDING',
  Success = 'SUCCESS',
  Failed = 'FAILED',
  Cancelled = 'CANCELLED',
  Timeout = 'TIMEOUT',
}

export enum OrderFulfillmentStatus {
  Pending = 'pending',
  Confirmed = 'confirmed',
  Packed = 'packed',
  Shipped = 'shipped',
  Delivered = 'delivered',
  Cancelled = 'cancelled',
  Returned = 'returned',
  Refunded = 'refunded',
}

export enum StockTransferStatus {
  Requested = 'requested',
  Approved = 'approved',
  InTransit = 'in_transit',
  Received = 'received',
  Rejected = 'rejected',
}

export enum CourierPartner {
  Pathao = 'pathao',
  Steadfast = 'steadfast',
  Redx = 'redx',
  SelfPickup = 'self_pickup',
}

export type Locale = 'en' | 'bn';

/** All monetary values are integer poisha (100 poisha = 1 BDT). */
export type Poisha = number;

export interface Outlet {
  id: string;
  code: string;
  invoicePrefix: string;
  nameEn: string;
  nameBn: string;
  division: string;
  district: string;
  address: string;
  phone: string;
  hours: string;
  isActive: boolean;
}

export interface User {
  id: string;
  email: string;
  phone: string;
  name: string;
  role: Role;
  outletIds: string[];
  isActive: boolean;
  createdAt: string;
}

export interface AuthContext {
  user: User;
  token: string;
  expiresAt: string;
}

export interface Category {
  id: string;
  parentId: string | null;
  slug: string;
  nameEn: string;
  nameBn: string;
  sortOrder: number;
}

export interface ProductImage {
  id: string;
  productId: string;
  colorName: string;
  colorHex: string;
  url: string;
  altText: string;
  sortOrder: number;
}

export interface Product {
  id: string;
  categoryId: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  brand: string;
  fabric: string;
  descriptionEn: string;
  descriptionBn: string;
  basePricePoisha: Poisha;
  discountPricePoisha: Poisha | null;
  rating: number;
  tags: string[];
  /** Optional list of available sizes, populated by catalog listing responses. */
  sizes?: string[];
  isPublished: boolean;
  createdAt: string;
}

export interface Variant {
  id: string;
  productId: string;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string;
  priceOverridePoisha: Poisha | null;
  costPoisha: Poisha;
}

export interface InventoryItem {
  variantId: string;
  outletId: string;
  onHand: number;
  reserved: number;
  reorderLevel: number;
  updatedAt: string;
}

export type StockMovementReason =
  | 'sale'
  | 'return'
  | 'cancel_restock'
  | 'damage'
  | 'correction'
  | 'transfer_out'
  | 'transfer_in'
  | 'stock_in';

export interface StockMovement {
  id: string;
  variantId: string;
  outletId: string;
  beforeOnHand: number;
  delta: number;
  afterOnHand: number;
  reason: StockMovementReason;
  referenceType: 'order' | 'transfer' | 'adjustment' | 'purchase';
  referenceId: string;
  actorId: string | null;
  createdAt: string;
}

export interface StockTransferItem {
  variantId: string;
  qty: number;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  fromOutletId: string;
  toOutletId: string;
  status: StockTransferStatus;
  items: StockTransferItem[];
  notes: string;
  requestedBy: string;
  approvedBy: string | null;
  receivedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  label: string;
  division: string;
  district: string;
  upazila: string;
  streetLine: string;
  isDefault: boolean;
}

export interface Customer {
  id: string;
  userId: string | null;
  name: string;
  phone: string;
  email: string | null;
  tags: string[];
  notes: string;
  codFailedCount: number;
  isBlocked: boolean;
  blockReason: string | null;
  lifetimeValuePoisha: Poisha;
  createdAt: string;
}

export interface CartItem {
  variantSku: string;
  qty: number;
}

export interface Cart {
  sessionKey: string;
  customerId: string | null;
  couponCode: string | null;
  items: CartItem[];
  updatedAt: string;
}

export interface DeliveryZone {
  id: string;
  code: string;
  nameEn: string;
  nameBn: string;
  feePoisha: Poisha;
  freeAbovePoisha: Poisha | null;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed_poisha';
  discountValue: number;
  minCartPoisha: Poisha;
  categoryId: string | null;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
}

export interface Campaign {
  id: string;
  nameEn: string;
  nameBn: string;
  descriptionEn?: string | null;
  descriptionBn?: string | null;
  imageUrl: string;
  ctaText: string;
  ctaUrl: string;
  startDate: string;
  endDate: string;
  displayPriority: number;
  displayFrequency: 'every_visit' | 'once_per_session' | 'once_per_day';
  autoplayEnabled: boolean;
  autoplayInterval: number;
  status: 'draft' | 'published' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface CampaignCreateInput {
  nameEn: string;
  nameBn?: string;
  descriptionEn?: string;
  descriptionBn?: string;
  imageUrl: string;
  ctaText?: string;
  ctaUrl?: string;
  startDate: string;
  endDate: string;
  displayPriority?: number;
  displayFrequency?: 'every_visit' | 'once_per_session' | 'once_per_day';
  autoplayEnabled?: boolean;
  autoplayInterval?: number;
  status?: 'draft' | 'published' | 'inactive';
}

export interface OrderItem {
  id: string;
  orderId: string;
  variantId: string;
  sku: string;
  productName: string;
  colorName: string;
  size: string;
  qty: number;
  unitPricePoisha: Poisha;
  lineTotalPoisha: Poisha;
}

export interface ShippingAddressSnapshot {
  recipientName: string;
  phone: string;
  division: string;
  district: string;
  upazila: string;
  streetLine: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  outletId: string;
  customerId: string;
  staffId: string | null;
  channel: OrderChannel;
  utmSource: string | null;
  deliveryMethod: DeliveryMethod;
  deliveryZoneId: string | null;
  shippingAddress: ShippingAddressSnapshot;
  deliveryNotes: string;
  paymentMethod: PaymentProviderCode;
  paymentStatus: OrderPaymentStatus;
  fulfillmentStatus: OrderFulfillmentStatus;
  subtotalPoisha: Poisha;
  discountPoisha: Poisha;
  vatPoisha: Poisha;
  deliveryFeePoisha: Poisha;
  grandTotalPoisha: Poisha;
  couponCode: string | null;
  reservationExpiresAt: string | null;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAttempt {
  id: string;
  orderId: string;
  provider: PaymentProviderCode;
  attemptStatus: PaymentAttemptStatus;
  amountPoisha: Poisha;
  gatewayPaymentId: string | null;
  trxId: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  outletId: string;
  issuedAt: string;
  subtotalPoisha: Poisha;
  discountPoisha: Poisha;
  vatPoisha: Poisha;
  deliveryFeePoisha: Poisha;
  grandTotalPoisha: Poisha;
}

export interface Refund {
  id: string;
  creditNoteNumber: string;
  orderId: string;
  amountPoisha: Poisha;
  reason: string;
  restockOutletId: string | null;
  issuedBy: string;
  createdAt: string;
}

export interface Shipment {
  id: string;
  orderId: string;
  courierPartner: CourierPartner;
  consignmentId: string | null;
  trackingStatus: string;
  codAmountPoisha: Poisha;
  codReconciled: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorRole: Role;
  outletId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeSummary: string | null;
  afterSummary: string | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  outletId: string | null;
  targetRole: Role;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface Wishlist {
  id: string;
  userId: string;
  productId: string;
  createdAt: string;
}

export interface WishlistItem {
  id: string;
  productId: string;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Customer contact inbox                                                     */
/* -------------------------------------------------------------------------- */

export const CONTACT_MESSAGE_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
] as const;

export type ContactMessageStatus = (typeof CONTACT_MESSAGE_STATUSES)[number];

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  branchId: string | null;
  branchNameEn?: string | null;
  branchNameBn?: string | null;
  status: ContactMessageStatus;
  assignedTo: string | null;
  assignedToName?: string | null;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContactMessageSummary {
  total: number;
  new: number;
  inProgress: number;
  resolved: number;
  closed: number;
}

export interface ContactMessageListResult {
  items: ContactMessage[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: ContactMessageSummary;
}

export interface ContactMessageSubmitInput {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  branchId?: string | null;
}

export interface ContactMessageSubmitResult {
  id: string;
  status: ContactMessageStatus;
  subject: string;
  createdAt: string;
}

export interface ContactMessageAdminFilters {
  status?: ContactMessageStatus | 'ALL';
  /** Outlet id, 'ALL', or 'UNASSIGNED' (admin-only global inbox). */
  branchId?: string;
  /** Staff user id or 'UNASSIGNED'. */
  assignedTo?: string;
  query?: string;
  /** ISO date (YYYY-MM-DD or full timestamp). */
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface ContactAssignee {
  id: string;
  name: string;
  email: string;
  role: Role;
  outletIds: string[];
}
