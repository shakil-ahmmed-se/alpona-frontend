/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Category, DeliveryZone, Product, Variant } from '../../shared/types/domain';
import { getDiscountPercent } from './productPreview';

export type GallerySlideKind = 'studio' | 'on_person' | 'detail' | 'atelier';

export interface ProductGallerySlide {
  id: string;
  kind: GallerySlideKind;
  labelKey: 'slideStudio' | 'slideOnPerson' | 'slideDetail' | 'slideAtelier';
  url: string;
  imageClassName: string;
}

export interface BuildGalleryParams {
  primaryImageUrl: string;
  onPersonImageUrl: string;
  atelierImageUrl: string;
  secondaryImageUrl?: string | null;
}

/**
 * Builds the ordered product gallery slides: studio shot, on-person fit photo,
 * fabric/detail close-up, and boutique atelier context.
 */
export function buildProductGallerySlides({
  primaryImageUrl,
  onPersonImageUrl,
  atelierImageUrl,
  secondaryImageUrl = null,
}: BuildGalleryParams): ProductGallerySlide[] {
  return [
    {
      id: 'studio',
      kind: 'studio',
      labelKey: 'slideStudio',
      url: primaryImageUrl,
      imageClassName: 'object-cover object-center',
    },
    {
      id: 'on-person',
      kind: 'on_person',
      labelKey: 'slideOnPerson',
      url: onPersonImageUrl,
      imageClassName: 'object-cover object-top',
    },
    {
      id: 'detail',
      kind: 'detail',
      labelKey: 'slideDetail',
      url: secondaryImageUrl || primaryImageUrl,
      imageClassName: secondaryImageUrl
        ? 'object-cover object-center'
        : 'object-cover object-top scale-125',
    },
    {
      id: 'atelier',
      kind: 'atelier',
      labelKey: 'slideAtelier',
      url: atelierImageUrl,
      imageClassName: 'object-cover object-center',
    },
  ];
}

export interface VariantPriceSummary {
  displayPricePoisha: number;
  compareAtPoisha: number | null;
  discountPercent: number | null;
}

/**
 * Computes consistent effective price, strikethrough base price, and discount %
 * respecting per-variant price overrides.
 */
export function computeVariantPriceSummary(
  product: Pick<Product, 'basePricePoisha' | 'discountPricePoisha'>,
  variant?: Pick<Variant, 'priceOverridePoisha'> | null,
): VariantPriceSummary {
  const effectivePrice =
    variant?.priceOverridePoisha ?? product.discountPricePoisha ?? product.basePricePoisha;
  const basePrice = product.basePricePoisha;

  if (effectivePrice < basePrice) {
    return {
      displayPricePoisha: effectivePrice,
      compareAtPoisha: basePrice,
      discountPercent: getDiscountPercent(basePrice, effectivePrice),
    };
  }

  return {
    displayPricePoisha: effectivePrice,
    compareAtPoisha: null,
    discountPercent: null,
  };
}

export interface DeliveryZoneDisplay {
  id: string;
  code: string;
  label: string;
  eta: string;
  feePoisha: number;
  freeAbovePoisha: number | null;
  isPickup: boolean;
}

/**
 * Normalizes DeliveryZone records into concise PDP display rows with fee, threshold, and ETA.
 */
export function formatDeliveryZoneInfo(
  zone: DeliveryZone,
  locale: 'en' | 'bn',
): DeliveryZoneDisplay {
  const isPickup = zone.code === 'OUTLET_PICKUP';
  const rawName = locale === 'bn' ? zone.nameBn : zone.nameEn;

  const etaMatch = rawName.match(/\(([^)]+)\)/);
  const eta = etaMatch ? etaMatch[1] : isPickup ? (locale === 'bn' ? '২ ঘণ্টা' : '2h ready') : '';
  const label = rawName.replace(/\s*\([^)]*\)\s*$/, '').trim();

  return {
    id: zone.id,
    code: zone.code,
    label,
    eta,
    feePoisha: zone.feePoisha,
    freeAbovePoisha: zone.freeAbovePoisha,
    isPickup,
  };
}

export interface ProductSpecRow {
  labelEn: string;
  labelBn: string;
  valueEn: string;
  valueBn: string;
  mono?: boolean;
}

/**
 * Derives structured bilingual specification rows from product, category, variants, and selection.
 */
export function computeProductSpecs(
  product: Pick<Product, 'brand' | 'fabric' | 'tags' | 'categoryId'>,
  category: Pick<Category, 'nameEn' | 'nameBn'>,
  variants: ReadonlyArray<Pick<Variant, 'colorName' | 'size' | 'sku'>>,
  selectedSku: string | null,
): ProductSpecRow[] {
  const colors = Array.from(new Set(variants.map((v) => v.colorName)));
  const sizes = Array.from(new Set(variants.map((v) => v.size)));

  const fitNote =
    product.categoryId === 'cat-jeans'
      ? { en: 'Tailored slim-regular taper', bn: 'টেইলর্ড স্লিম-রেগুলার ফিট' }
      : product.categoryId === 'cat-kids'
        ? { en: 'Relaxed play-friendly cotton cut', bn: 'আরামদায়ক ও ঢিলেঢালা কাটিং' }
        : product.categoryId === 'cat-sarees'
          ? { en: 'Standard 12-haat length with blouse piece', bn: '১২ হাত প্রমাণ মাপ (ব্লাউজ পিসসহ)' }
          : { en: 'True-to-size regular fit', bn: 'সঠিক মাপের রেগুলার ফিট' };

  const rows: ProductSpecRow[] = [
    {
      labelEn: 'Brand',
      labelBn: 'ব্র্যান্ড',
      valueEn: product.brand,
      valueBn: product.brand,
    },
    {
      labelEn: 'Category',
      labelBn: 'ক্যাটাগরি',
      valueEn: category.nameEn,
      valueBn: category.nameBn,
    },
    {
      labelEn: 'Fabric',
      labelBn: 'কাপড়',
      valueEn: product.fabric,
      valueBn: product.fabric,
    },
    {
      labelEn: 'Fit & Cut',
      labelBn: 'ফিট ও কাটিং',
      valueEn: fitNote.en,
      valueBn: fitNote.bn,
    },
  ];

  if (colors.length > 0) {
    rows.push({
      labelEn: 'Available Colors',
      labelBn: 'উপলব্ধ রঙ',
      valueEn: colors.join(', '),
      valueBn: colors.join(', '),
    });
  }

  if (sizes.length > 0) {
    rows.push({
      labelEn: 'Size Range',
      labelBn: 'সাইজ পরিসর',
      valueEn: sizes.join(', '),
      valueBn: sizes.join(', '),
    });
  }

  if (selectedSku) {
    rows.push({
      labelEn: 'Selected SKU',
      labelBn: 'নির্বাচিত SKU',
      valueEn: selectedSku,
      valueBn: selectedSku,
      mono: true,
    });
  }

  rows.push({
    labelEn: 'Origin',
    labelBn: 'উৎপাদন',
    valueEn: 'Crafted in Bangladesh',
    valueBn: 'বাংলাদেশে তৈরি',
  });

  return rows;
}

/**
 * Wraps gallery slide index cleanly for previous / next navigation.
 */
export function stepGalleryIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (current + delta + total) % total;
}
