/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { HERO_BANNER_IMAGE } from '../../mocks/seed';

export const CATEGORY_PREVIEW_IMAGES: Record<string, string> = {
  'cat-panjabi': '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
  'cat-shirts': '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
  'cat-tshirts': '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
  'cat-jeans': '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
  'cat-kurtis': '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
  'cat-threepiece': '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
  'cat-sarees': '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
  'cat-kids': '/src/assets/images/kids_cotton_apparel_1797252665030.jpg',
  'cat-accessories': '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
};

export const CATALOG_COLOR_FILTERS = [
  { name: 'Navy', hex: '#1E3A5F' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Ivory', hex: '#EDE8DC' },
  { name: 'Crimson', hex: '#991B1B' },
  { name: 'Olive', hex: '#4D5D3B' },
  { name: 'Charcoal', hex: '#27272A' },
  { name: 'Ochre', hex: '#B45309' },
] as const;

export const CATALOG_SIZE_FILTERS = [
  'S',
  'M',
  'L',
  'XL',
  '30',
  '32',
  '34',
  '36',
  'Free',
  '2Y',
  '4Y',
  '6Y',
  '8Y',
] as const;

export const CATEGORY_ON_PERSON_IMAGES: Record<string, string> = {
  'cat-panjabi': '/src/assets/images/mens_panjabi_fit_1797936690205.jpg',
  'cat-shirts': '/src/assets/images/casual_shirt_fit_1797936690881.jpg',
  'cat-tshirts': '/src/assets/images/casual_shirt_fit_1797936690881.jpg',
  'cat-jeans': '/src/assets/images/casual_shirt_fit_1797936690881.jpg',
  'cat-kurtis': '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
  'cat-threepiece': '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
  'cat-sarees': '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
  'cat-kids': '/src/assets/images/kids_cotton_fit_1797936701593.jpg',
  'cat-accessories': '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
};

export function getCategoryPreviewImage(categoryId: string): string {
  return CATEGORY_PREVIEW_IMAGES[categoryId] ?? HERO_BANNER_IMAGE;
}

export function getOnPersonFitImage(categoryId: string): string {
  return CATEGORY_ON_PERSON_IMAGES[categoryId] ?? HERO_BANNER_IMAGE;
}

export function getDiscountPercent(basePoisha: number, discountPoisha: number | null): number | null {
  if (discountPoisha === null || discountPoisha >= basePoisha || basePoisha <= 0) return null;
  return Math.round(((basePoisha - discountPoisha) / basePoisha) * 100);
}
