/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import {
  DeliveryMethod,
  OrderChannel,
  PaymentProviderCode,
  Role,
} from '../types/domain';

export const BdPhoneSchema = z
  .string()
  .trim()
  .regex(/^01[3-9]\d{8}$/, 'validation.bd_phone_invalid');

export const PoishaSchema = z
  .number()
  .int('validation.money_must_be_integer_poisha')
  .nonnegative('validation.money_non_negative');

export const ShippingAddressSchema = z.object({
  recipientName: z.string().trim().min(2, 'validation.name_required').max(120),
  phone: BdPhoneSchema,
  division: z.string().trim().min(2, 'validation.division_required'),
  district: z.string().trim().min(2, 'validation.district_required'),
  upazila: z.string().trim().min(2, 'validation.upazila_required'),
  streetLine: z.string().trim().min(5, 'validation.street_required').max(240),
});

export const CartItemSchema = z.object({
  variantSku: z.string().trim().min(3, 'validation.sku_required'),
  qty: z.number().int().min(1, 'validation.qty_min_1').max(5, 'validation.qty_max_5'),
});

export const CheckoutInputSchema = z.object({
  idempotencyKey: z.string().uuid('validation.idempotency_uuid'),
  outletId: z.string().trim().min(2, 'validation.outlet_required'),
  channel: z.nativeEnum(OrderChannel).default(OrderChannel.Web),
  deliveryMethod: z.nativeEnum(DeliveryMethod),
  deliveryZoneId: z.string().trim().nullable(),
  paymentMethod: z.nativeEnum(PaymentProviderCode),
  shippingAddress: ShippingAddressSchema,
  email: z.string().trim().email('validation.email_invalid').optional().or(z.literal('')),
  deliveryNotes: z.string().trim().max(300).default(''),
  couponCode: z.string().trim().max(32).nullable().default(null),
  utmSource: z.string().trim().max(64).nullable().default(null),
  items: z.array(CartItemSchema).min(1, 'validation.cart_empty'),
  acceptedTerms: z.literal(true, {
    message: 'validation.terms_required',
  }),
});

export const StockAdjustmentSchema = z.object({
  variantId: z.string().trim().min(2),
  outletId: z.string().trim().min(2),
  delta: z.number().int().refine((n) => n !== 0, 'validation.delta_nonzero'),
  reason: z.enum(['damage', 'correction', 'return', 'stock_in']),
  note: z.string().trim().min(3, 'validation.note_required').max(200),
});

export const StockTransferCreateSchema = z
  .object({
    fromOutletId: z.string().trim().min(2),
    toOutletId: z.string().trim().min(2),
    notes: z.string().trim().max(240).default(''),
    items: z
      .array(
        z.object({
          variantId: z.string().trim().min(2),
          qty: z.number().int().min(1),
        }),
      )
      .min(1),
  })
  .refine((val) => val.fromOutletId !== val.toOutletId, {
    message: 'validation.transfer_same_outlet',
    path: ['toOutletId'],
  });

export const StaffUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: BdPhoneSchema,
  role: z.nativeEnum(Role),
  outletIds: z.array(z.string().trim().min(2)),
});

export const StaffQuickOrderSchema = CheckoutInputSchema.extend({
  staffDiscountPercent: z.number().min(0).max(100).default(0),
  collectPaymentNow: z.boolean().default(false),
  acceptedTerms: z.literal(true).default(true),
});

export const ProductCreateWithVariantsSchema = z.object({
  categoryId: z.string().trim().min(2),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  nameEn: z.string().trim().min(2).max(160),
  nameBn: z.string().trim().min(2).max(160),
  brand: z.string().trim().min(2).max(80),
  fabric: z.string().trim().min(2).max(100),
  descriptionEn: z.string().trim().min(5).max(600),
  descriptionBn: z.string().trim().min(2).max(600),
  basePricePoisha: PoishaSchema.refine((n) => n > 0, 'Price must be greater than zero'),
  discountPricePoisha: PoishaSchema.nullable().default(null),
  tags: z.array(z.string().trim().min(1)).default([]),
  isPublished: z.boolean().default(true),
  colors: z
    .array(
      z.object({
        colorName: z.string().trim().min(2).max(40),
        colorHex: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/),
      }),
    )
    .min(1),
  sizes: z.array(z.string().trim().min(1).max(20)).min(1),
  initialStockPerOutlet: z.number().int().min(0).max(500).default(8),
});

export const OrderRefundSchema = z.object({
  amountPoisha: PoishaSchema.refine((n) => n > 0, 'Refund amount must be greater than zero'),
  reason: z.string().trim().min(4, 'validation.note_required').max(240),
  restock: z.boolean().default(true),
});

export const CustomerProfileUpdateSchema = z.object({
  notes: z.string().trim().max(400).default(''),
  tags: z.array(z.string().trim().min(1).max(32)).default([]),
});

export const OutletCreateSchema = z.object({
  code: z.string().trim().min(3).max(16),
  invoicePrefix: z.string().trim().min(3).max(10),
  nameEn: z.string().trim().min(2).max(120),
  nameBn: z.string().trim().min(2).max(120),
  division: z.string().trim().min(2).max(60),
  district: z.string().trim().min(2).max(60),
  address: z.string().trim().min(5).max(200),
  phone: BdPhoneSchema,
  hours: z.string().trim().min(3).max(80),
});

export const PlatformSettingsPatchSchema = z.object({
  vatRatePercent: z.number().min(0).max(25),
  codFailBlockThreshold: z.number().int().min(1).max(10),
  reservationTtlMinutes: z.number().int().min(5).max(120),
});

export type CheckoutInput = z.infer<typeof CheckoutInputSchema>;
export type StaffQuickOrderInput = z.infer<typeof StaffQuickOrderSchema>;
export type StockAdjustmentInput = z.infer<typeof StockAdjustmentSchema>;
export type StockTransferCreateInput = z.infer<typeof StockTransferCreateSchema>;
export type StaffUserInput = z.infer<typeof StaffUserSchema>;
export type ProductCreateWithVariantsInput = z.infer<typeof ProductCreateWithVariantsSchema>;
export type OrderRefundInput = z.infer<typeof OrderRefundSchema>;
export type CustomerProfileUpdateInput = z.infer<typeof CustomerProfileUpdateSchema>;
export type OutletCreateInput = z.infer<typeof OutletCreateSchema>;
export type PlatformSettingsPatchInput = z.infer<typeof PlatformSettingsPatchSchema>;

