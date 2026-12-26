/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { HERO_BANNER_IMAGE } from '../../mocks/seed';

const IMAGES = {
  hero: HERO_BANNER_IMAGE,
  panjabiStudio: '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
  panjabiFit: '/src/assets/images/mens_panjabi_fit_1797936690205.jpg',
  casualStudio: '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
  casualFit: '/src/assets/images/casual_shirt_fit_1797936690881.jpg',
  womensStudio: '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
  womensFit: '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
  kidsStudio: '/src/assets/images/kids_cotton_apparel_1797252665030.jpg',
  kidsFit: '/src/assets/images/kids_cotton_fit_1797936701593.jpg',
} as const;

export interface CategoryImagePair {
  /** Studio / flat-lay or main category shot. */
  primary: string;
  /** Alternate model / on-person shot used on hover. */
  secondary: string;
}

/**
 * Catalog images are mapped by both backend category ids (`cat-kurti`,
 * `cat-shirt`, `cat-kids`, ...) and legacy mock ids (`cat-kurtis`,
 * `cat-shirts`, `cat-kids`, ...), so API and mock modes look consistent.
 */
const CATEGORY_IMAGE_PAIRS: Record<string, CategoryImagePair> = {
  // Backend seed ids
  'cat-panjabi': { primary: IMAGES.panjabiStudio, secondary: IMAGES.panjabiFit },
  'cat-fatua': { primary: IMAGES.panjabiStudio, secondary: IMAGES.panjabiFit },
  'cat-shirt': { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  'cat-kurti': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-saree': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-jamdani': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-kamiz': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-shawl': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-bag': { primary: IMAGES.womensFit, secondary: IMAGES.womensStudio },
  'cat-kids': { primary: IMAGES.kidsStudio, secondary: IMAGES.kidsFit },
  // Backend slugs (used if a category id is ever passed as a slug)
  panjabi: { primary: IMAGES.panjabiStudio, secondary: IMAGES.panjabiFit },
  fatua: { primary: IMAGES.panjabiStudio, secondary: IMAGES.panjabiFit },
  shirt: { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  kurti: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  saree: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  jamdani: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'salwar-kamiz': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  shawl: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'jute-bag': { primary: IMAGES.womensFit, secondary: IMAGES.womensStudio },
  'kids-wear': { primary: IMAGES.kidsStudio, secondary: IMAGES.kidsFit },
  // Mock seed ids
  'cat-shirts': { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  'cat-tshirts': { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  'cat-jeans': { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  'cat-kurtis': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-threepiece': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-sarees': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'cat-accessories': { primary: IMAGES.womensFit, secondary: IMAGES.womensStudio },
  // Mock slugs
  shirts: { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  't-shirts': { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  jeans: { primary: IMAGES.casualStudio, secondary: IMAGES.casualFit },
  kurtis: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  sarees: { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  'three-piece': { primary: IMAGES.womensStudio, secondary: IMAGES.womensFit },
  accessories: { primary: IMAGES.womensFit, secondary: IMAGES.womensStudio },
  kids: { primary: IMAGES.kidsStudio, secondary: IMAGES.kidsFit },
};

export const CATEGORY_PREVIEW_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(CATEGORY_IMAGE_PAIRS).map(([key, pair]) => [key, pair.primary]),
);

export const CATALOG_COLOR_FILTERS = [
  { name: 'Navy', hex: '#1E3A5F' },
  { name: 'Crimson', hex: '#991B1B' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Olive', hex: '#4D5D3B' },
  { name: 'Natural Jute', hex: '#C8B08A' },
  { name: 'Charcoal', hex: '#27272A' },
  { name: 'Ochre', hex: '#B45309' },
  { name: 'Ivory', hex: '#EDE8DC' },
] as const;

export const CATALOG_SIZE_FILTERS = [
  'S',
  'M',
  'L',
  'XL',
  'Free',
  '30',
  '32',
  '34',
  '36',
  '2Y',
  '4Y',
  '6Y',
  '8Y',
] as const;

export const CATEGORY_ON_PERSON_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(CATEGORY_IMAGE_PAIRS).map(([key, pair]) => [key, pair.secondary]),
);

const FALLBACK_PAIR: CategoryImagePair = { primary: IMAGES.hero, secondary: IMAGES.hero };

export function getCategoryImagePair(categoryId: string): CategoryImagePair {
  return CATEGORY_IMAGE_PAIRS[categoryId] ?? FALLBACK_PAIR;
}

export function getCategoryPreviewImage(categoryId: string): string {
  return getCategoryImagePair(categoryId).primary;
}

export function getOnPersonFitImage(categoryId: string): string {
  return getCategoryImagePair(categoryId).secondary;
}

function hashProductId(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * Deterministic primary/secondary image pair for a product card. Alternating
 * studio and model shots across products of the same category prevents a
 * repetitive grid while keeping the hover image from the same fabric story.
 */
export function getProductCardImages(
  categoryId: string,
  productId: string,
): CategoryImagePair {
  const pair = getCategoryImagePair(categoryId);
  if (pair.primary === pair.secondary) return pair;
  return hashProductId(productId) % 2 === 0
    ? pair
    : { primary: pair.secondary, secondary: pair.primary };
}

export function getDiscountPercent(basePoisha: number, discountPoisha: number | null): number | null {
  if (discountPoisha === null || discountPoisha >= basePoisha || basePoisha <= 0) return null;
  return Math.round(((basePoisha - discountPoisha) / basePoisha) * 100);
}
