/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Category } from '../../shared/types/domain';

export type CollectionGroupSlug = 'women' | 'men' | 'kids';

export interface CollectionGroupDefinition {
  slug: CollectionGroupSlug;
  /** Category slugs (backend + mock data) that belong to this collection group. */
  categorySlugs: ReadonlyArray<string>;
}

export const COLLECTION_GROUPS: ReadonlyArray<CollectionGroupDefinition> = [
  {
    slug: 'women',
    categorySlugs: [
      'kurti',
      'saree',
      'salwar-kamiz',
      'shawl',
      'jute-bag',
      'jamdani',
      'kurtis',
      'sarees',
      'three-piece',
      'accessories',
    ],
  },
  {
    slug: 'men',
    categorySlugs: ['panjabi', 'shirt', 'fatua', 'shirts', 't-shirts', 'jeans'],
  },
  {
    slug: 'kids',
    categorySlugs: ['kids-wear', 'kids'],
  },
];

export const COLLECTION_GROUP_SLUGS: ReadonlyArray<CollectionGroupSlug> = COLLECTION_GROUPS.map(
  (group) => group.slug,
);

export function isCollectionGroupSlug(value: string | null | undefined): value is CollectionGroupSlug {
  return value === 'women' || value === 'men' || value === 'kids';
}

export function getCollectionGroup(slug: CollectionGroupSlug): CollectionGroupDefinition {
  return COLLECTION_GROUPS.find((group) => group.slug === slug)!;
}

function findGroupByOwnSlugOrCategorySlug(slug: string): CollectionGroupSlug | null {
  if (isCollectionGroupSlug(slug)) return slug;
  for (const group of COLLECTION_GROUPS) {
    if (group.categorySlugs.includes(slug)) return group.slug;
  }
  return null;
}

/**
 * Resolves the top-level collection (Women / Men / Kids) for a category.
 * Works for both the flat backend category seed and the nested mock seed.
 */
export function getGroupForCategory(
  categories: ReadonlyArray<Category>,
  category: Category,
): CollectionGroupSlug | null {
  const direct = findGroupByOwnSlugOrCategorySlug(category.slug);
  if (direct) return direct;

  let parentId = category.parentId;
  const visited = new Set<string>([category.id]);
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = categories.find((item) => item.id === parentId);
    if (!parent) break;
    const parentGroup = findGroupByOwnSlugOrCategorySlug(parent.slug);
    if (parentGroup) return parentGroup;
    parentId = parent.parentId;
  }
  return null;
}

/**
 * Categories that should be listed under a group in the nav / filter sidebar.
 * The group placeholder node itself (mock seed) is omitted.
 */
export function getCategoriesForGroup(
  categories: ReadonlyArray<Category>,
  groupSlug: CollectionGroupSlug,
): Category[] {
  return categories
    .filter((category) => !isCollectionGroupSlug(category.slug))
    .filter((category) => getGroupForCategory(categories, category) === groupSlug)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn));
}

export function getBrowsableCategories(categories: ReadonlyArray<Category>): Category[] {
  const groupNodeIds = new Set(
    categories
      .filter((category) => category.parentId === null && isCollectionGroupSlug(category.slug))
      .map((category) => category.id),
  );

  return categories
    .filter((category) => !groupNodeIds.has(category.id) && !isCollectionGroupSlug(category.slug))
    .sort((a, b) => {
      const aRoot = a.parentId === null ? 0 : 1;
      const bRoot = b.parentId === null ? 0 : 1;
      if (aRoot !== bRoot) return aRoot - bRoot;
      return a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn);
    });
}
