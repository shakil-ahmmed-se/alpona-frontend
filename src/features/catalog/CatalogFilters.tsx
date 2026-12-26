/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import type { Category } from '../../shared/types/domain';
import { CATALOG_COLOR_FILTERS, CATALOG_SIZE_FILTERS } from './productPreview';
import {
  COLLECTION_GROUP_SLUGS,
  getBrowsableCategories,
  getCategoriesForGroup,
  isCollectionGroupSlug,
} from './collectionHelpers';

export interface CatalogFilterState {
  topCategorySlug: string;
  subCategorySlug: string;
  colorFilter: string;
  sizeFilter: string;
  minPriceBdt: string;
  maxPriceBdt: string;
  inStockOnly: boolean;
  discountedOnly: boolean;
}

interface CatalogFiltersProps extends CatalogFilterState {
  categories: Category[];
  hasActiveFilters: boolean;
  onSelectCollection: (slug: string) => void;
  onSelectSubCategory: (slug: string) => void;
  onColorChange: (name: string) => void;
  onSizeChange: (size: string) => void;
  onMinPriceChange: (value: string) => void;
  onMaxPriceChange: (value: string) => void;
  onInStockOnlyChange: (value: boolean) => void;
  onDiscountedOnlyChange: (value: boolean) => void;
  onReset: () => void;
}

const GROUP_LABEL_KEYS = {
  women: 'women',
  men: 'men',
  kids: 'kids',
} as const;

export function CatalogFilters({
  categories,
  topCategorySlug,
  subCategorySlug,
  colorFilter,
  sizeFilter,
  minPriceBdt,
  maxPriceBdt,
  inStockOnly,
  discountedOnly,
  hasActiveFilters,
  onSelectCollection,
  onSelectSubCategory,
  onColorChange,
  onSizeChange,
  onMinPriceChange,
  onMaxPriceChange,
  onInStockOnlyChange,
  onDiscountedOnlyChange,
  onReset,
}: CatalogFiltersProps) {
  const { locale, dict } = useI18n();

  const visibleGroups = COLLECTION_GROUP_SLUGS.filter(
    (group) => getCategoriesForGroup(categories, group).length > 0,
  );
  const subCategories = isCollectionGroupSlug(topCategorySlug)
    ? getCategoriesForGroup(categories, topCategorySlug)
    : getBrowsableCategories(categories);

  const sectionTitle = 'text-[11px] font-semibold uppercase tracking-[0.16em] text-ink';
  const chipBase =
    'inline-flex h-8 min-w-8 items-center justify-center border px-2.5 text-[11px] font-medium transition-colors cursor-pointer';
  const chipIdle = 'border-ink/15 bg-transparent text-stone-700 hover:border-ink/50 hover:text-ink';
  const chipActive = 'border-ink bg-ink text-ivory';

  return (
    <div className="space-y-7">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-2xl font-medium leading-none text-ink">
          {dict.storefront.filterTitle}
        </h3>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] font-medium uppercase tracking-[0.12em] text-wine underline-offset-4 hover:underline cursor-pointer"
          >
            {dict.actions.resetFilters}
          </button>
        )}
      </div>

      {/* Collection group */}
      <fieldset className="space-y-3">
        <legend className={sectionTitle}>{dict.storefront.filterCollection}</legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={topCategorySlug === 'all' && !subCategorySlug}
            onClick={() => onSelectCollection('all')}
            className={`${chipBase} ${
              topCategorySlug === 'all' && !subCategorySlug ? chipActive : chipIdle
            }`}
          >
            {dict.storefront.filterAllStyles}
          </button>
          {visibleGroups.map((group) => {
            const selected = topCategorySlug === group;
            return (
              <button
                key={group}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectCollection(group)}
                className={`${chipBase} ${selected ? chipActive : chipIdle}`}
              >
                {dict.nav[GROUP_LABEL_KEYS[group]]}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Category */}
      {subCategories.length > 0 && (
        <fieldset className="space-y-2.5 border-t border-ink/10 pt-6">
          <legend className={sectionTitle}>{dict.storefront.filterCategory}</legend>
          <ul className="space-y-0.5">
            {subCategories.map((cat) => {
              const selected = subCategorySlug === cat.slug;
              return (
                <li key={cat.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectSubCategory(selected ? '' : cat.slug)}
                    className={`group flex w-full items-center justify-between gap-2 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                      selected ? 'font-semibold text-wine' : 'text-stone-700 hover:text-ink'
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      {locale === 'bn' ? cat.nameBn : cat.nameEn}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {/* Colour */}
      <fieldset className="space-y-3 border-t border-ink/10 pt-6">
        <legend className={`${sectionTitle} flex w-full items-center justify-between gap-2`}>
          <span>{dict.storefront.colorFilter}</span>
          {colorFilter && (
            <span className="font-normal normal-case tracking-normal text-stone-500">
              {colorFilter}
            </span>
          )}
        </legend>
        <div className="flex flex-wrap gap-2.5">
          {CATALOG_COLOR_FILTERS.map((color) => {
            const selected = colorFilter === color.name;
            return (
              <button
                key={color.name}
                type="button"
                title={color.name}
                aria-label={color.name}
                aria-pressed={selected}
                onClick={() => onColorChange(selected ? '' : color.name)}
                className={`relative flex h-8 w-8 items-center justify-center rounded-full border border-ink/15 transition-shadow cursor-pointer ${
                  selected ? 'ring-2 ring-ink ring-offset-2 ring-offset-ivory' : 'hover:ring-1 hover:ring-ink/40 hover:ring-offset-2 hover:ring-offset-ivory'
                }`}
                style={{ backgroundColor: color.hex }}
              >
                {selected && (
                  <Check
                    className={`h-3.5 w-3.5 ${
                      color.name === 'Ivory' || color.name === 'Natural Jute' ? 'text-ink' : 'text-white'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Size */}
      <fieldset className="space-y-3 border-t border-ink/10 pt-6">
        <legend className={sectionTitle}>{dict.storefront.sizeFilter}</legend>
        <div className="flex flex-wrap gap-2">
          {CATALOG_SIZE_FILTERS.map((size) => {
            const selected = sizeFilter === size;
            return (
              <button
                key={size}
                type="button"
                aria-pressed={selected}
                onClick={() => onSizeChange(selected ? '' : size)}
                className={`${chipBase} ${selected ? chipActive : chipIdle}`}
              >
                {size}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Price */}
      <fieldset className="space-y-3 border-t border-ink/10 pt-6">
        <legend className={sectionTitle}>{dict.storefront.filterPrice}</legend>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1.5">
            <span className="block text-[11px] text-stone-500">{dict.storefront.priceMin}</span>
            <input
              type="text"
              inputMode="numeric"
              value={minPriceBdt}
              onChange={(e) => onMinPriceChange(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="500"
              className="w-full border border-ink/15 bg-transparent px-3 py-2 text-xs text-ink tabular-nums placeholder:text-stone-400 focus:border-ink focus:outline-none"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-[11px] text-stone-500">{dict.storefront.priceMax}</span>
            <input
              type="text"
              inputMode="numeric"
              value={maxPriceBdt}
              onChange={(e) => onMaxPriceChange(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="9000"
              className="w-full border border-ink/15 bg-transparent px-3 py-2 text-xs text-ink tabular-nums placeholder:text-stone-400 focus:border-ink focus:outline-none"
            />
          </label>
        </div>
      </fieldset>

      {/* Availability */}
      <fieldset className="space-y-3 border-t border-ink/10 pt-6">
        <legend className={sectionTitle}>{dict.storefront.filterAvailability}</legend>
        <div className="space-y-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-stone-700">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => onInStockOnlyChange(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[#7c1f1a]"
            />
            {dict.storefront.inStockOnly}
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-stone-700">
            <input
              type="checkbox"
              checked={discountedOnly}
              onChange={(e) => onDiscountedOnlyChange(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[#7c1f1a]"
            />
            {dict.storefront.discountedOnly}
          </label>
        </div>
      </fieldset>
    </div>
  );
}
