/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, MessageSquareShare, Pencil, Plus, Search, X } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { ProductCreateWithVariantsSchema } from '../../shared/schemas/domain';
import type {
  Category,
  InventoryItem,
  Outlet,
  Product,
  Variant,
} from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { toPoisha } from '../../shared/utils/money';
import { CATALOG_COLOR_FILTERS } from '../catalog/productPreview';
import { buildFcommerceQuoteMessage } from './reportsAndFcommerce';

interface BackOfficeCatalogViewProps {
  products: Product[];
  variants: Variant[];
  categories: Category[];
  inventory: InventoryItem[];
  outlets: Outlet[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeCatalogView({
  products,
  variants,
  categories,
  inventory,
  outlets,
  onRefresh,
  onError,
}: BackOfficeCatalogViewProps) {
  const { session, activeOutletId, handleApiError } = useAuth();
  const { locale, dict, formatPrice, formatCount } = useI18n();

  const canCreate = useCan('catalog:create');
  const canUpdate = useCan('catalog:update');

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [pubFilter, setPubFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameBn, setEditNameBn] = useState('');
  const [editBaseBdt, setEditBaseBdt] = useState('');
  const [editDiscountBdt, setEditDiscountBdt] = useState('');
  const [editFabric, setEditFabric] = useState('');
  const [editTags, setEditTags] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameBn, setNewNameBn] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('cat-panjabi');
  const [newBrand, setNewBrand] = useState('Alpona Heritage');
  const [newFabric, setNewFabric] = useState('100% Combed Cotton');
  const [newBaseBdt, setNewBaseBdt] = useState('2200');
  const [newDiscountBdt, setNewDiscountBdt] = useState('');
  const [newSizesText, setNewSizesText] = useState('S, M, L, XL');
  const [newColors, setNewColors] = useState<string[]>(['Navy', 'Teal']);
  const [newInitialStock, setNewInitialStock] = useState('8');
  const [formErr, setFormErr] = useState<string | null>(null);

  const [quoteProduct, setQuoteProduct] = useState<Product | null>(null);
  const [quoteVariantId, setQuoteVariantId] = useState('');
  const [copiedQuote, setCopiedQuote] = useState<'msg' | 'url' | null>(null);

  useEscapeKey(Boolean(editingProduct || createOpen || quoteProduct), () => {
    setEditingProduct(null);
    setCreateOpen(false);
    setQuoteProduct(null);
  });

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const leafCategories = useMemo(
    () => categories.filter((c) => c.parentId !== null),
    [categories],
  );

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, Variant[]>();
    for (const v of variants) {
      const list = map.get(v.productId) ?? [];
      list.push(v);
      map.set(v.productId, list);
    }
    return map;
  }, [variants]);

  const stockByVariant = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of inventory) {
      const avail = Math.max(0, inv.onHand - inv.reserved);
      map.set(inv.variantId, (map.get(inv.variantId) ?? 0) + avail);
    }
    return map;
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (pubFilter === 'published' && !p.isPublished) return false;
      if (pubFilter === 'draft' && p.isPublished) return false;
      if (!q) return true;
      return (
        p.nameEn.toLowerCase().includes(q) ||
        p.nameBn.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [products, query, catFilter, pubFilter]);

  if (!session) return null;

  async function handleTogglePublish(product: Product) {
    if (!session) return;
    setBusyId(product.id);
    try {
      await repositories.products.update(session, product.id, {
        isPublished: !product.isPublished,
      });
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  function openEdit(product: Product) {
    setFormErr(null);
    setEditingProduct(product);
    setEditNameEn(product.nameEn);
    setEditNameBn(product.nameBn);
    setEditBaseBdt(String(Math.round(product.basePricePoisha / 100)));
    setEditDiscountBdt(
      product.discountPricePoisha !== null ? String(Math.round(product.discountPricePoisha / 100)) : '',
    );
    setEditFabric(product.fabric);
    setEditTags(product.tags.join(', '));
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!session || !editingProduct) return;
    setFormErr(null);
    const baseBdt = Number(editBaseBdt);
    const discBdt = editDiscountBdt.trim() ? Number(editDiscountBdt) : null;
    if (!Number.isFinite(baseBdt) || baseBdt <= 0) {
      setFormErr('Base price must be a positive BDT amount.');
      return;
    }
    if (discBdt !== null && (!Number.isFinite(discBdt) || discBdt <= 0 || discBdt >= baseBdt)) {
      setFormErr('Discount price must be lower than base price.');
      return;
    }

    setBusyId(editingProduct.id);
    try {
      await repositories.products.update(session, editingProduct.id, {
        nameEn: editNameEn.trim(),
        nameBn: editNameBn.trim() || editNameEn.trim(),
        basePricePoisha: toPoisha(baseBdt),
        discountPricePoisha: discBdt !== null ? toPoisha(discBdt) : null,
        fabric: editFabric.trim(),
        tags: editTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setEditingProduct(null);
      await onRefresh();
    } catch (err) {
      setFormErr(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setFormErr(null);

    const slugVal =
      newSlug.trim() ||
      newNameEn
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    const sizes = newSizesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedColors = CATALOG_COLOR_FILTERS.filter((c) => newColors.includes(c.name)).map((c) => ({
      colorName: c.name,
      colorHex: c.hex,
    }));

    const baseBdt = Number(newBaseBdt);
    const discBdt = newDiscountBdt.trim() ? Number(newDiscountBdt) : null;

    const parsed = ProductCreateWithVariantsSchema.safeParse({
      categoryId: newCategoryId,
      slug: slugVal,
      nameEn: newNameEn,
      nameBn: newNameBn.trim() || newNameEn,
      brand: newBrand,
      fabric: newFabric,
      descriptionEn: `Crafted in small batches from ${newFabric.toLowerCase()} for breathable comfort.`,
      descriptionBn: `${newFabric} দিয়ে তৈরি আরামদায়ক পোশাক।`,
      basePricePoisha: toPoisha(Number.isFinite(baseBdt) ? baseBdt : 0),
      discountPricePoisha: discBdt !== null && Number.isFinite(discBdt) ? toPoisha(discBdt) : null,
      tags: ['new'],
      isPublished: true,
      colors: selectedColors,
      sizes,
      initialStockPerOutlet: Number(newInitialStock) || 0,
    });

    if (!parsed.success) {
      setFormErr(parsed.error.issues[0]?.message ?? 'Invalid product fields.');
      return;
    }

    setBusyId('creating');
    try {
      await repositories.products.createWithVariants(session, parsed.data);
      setCreateOpen(false);
      setNewNameEn('');
      setNewNameBn('');
      setNewSlug('');
      await onRefresh();
    } catch (err) {
      setFormErr(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  function openQuoteModal(product: Product) {
    const pVariants = variantsByProduct.get(product.id) ?? [];
    setQuoteProduct(product);
    setQuoteVariantId(pVariants[0]?.id ?? '');
    setCopiedQuote(null);
  }

  const activeQuotePayload = useMemo(() => {
    if (!quoteProduct) return null;
    const pVariants = variantsByProduct.get(quoteProduct.id) ?? [];
    const variant = pVariants.find((v) => v.id === quoteVariantId) ?? pVariants[0];
    if (!variant) return null;
    const outletName =
      activeOutletId === 'ALL'
        ? 'All Outlets'
        : outlets.find((o) => o.id === activeOutletId)?.nameEn ?? activeOutletId;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://alpona.bd';
    return buildFcommerceQuoteMessage({
      baseOrigin: origin,
      product: quoteProduct,
      colorName: variant.colorName,
      size: variant.size,
      sku: variant.sku,
      availableStock: stockByVariant.get(variant.id) ?? 0,
      outletName,
    });
  }, [quoteProduct, quoteVariantId, variantsByProduct, activeOutletId, outlets, stockByVariant]);

  async function handleCopyText(text: string, kind: 'msg' | 'url') {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Ignore restricted iframe clipboard error; UI still reflects confirmation
      }
    }
    setCopiedQuote(kind);
    setTimeout(() => setCopiedQuote(null), 2000);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.catalogView.title}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {formatCount(products.length)} styles · {formatCount(variants.length)} SKU variants
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setFormErr(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {dict.backoffice.catalogView.addProduct}
          </button>
        )}
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-4 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-6 relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={dict.backoffice.catalogView.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.backoffice.catalogView.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter catalog by category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
          >
            <option value="all">{dict.storefront.allSubCategories}</option>
            {leafCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {locale === 'bn' ? c.nameBn : c.nameEn}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by publication status"
            value={pubFilter}
            onChange={(e) => setPubFilter(e.target.value as 'all' | 'published' | 'draft')}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
          >
            <option value="all">All visibility</option>
            <option value="published">{dict.backoffice.catalogView.published}</option>
            <option value="draft">{dict.backoffice.catalogView.draft}</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No products match filters"
          body="Clear search or category filters to view catalog items."
        />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Product · Brand</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 text-right font-medium">Variants</th>
                  <th className="py-3 px-4 text-right font-medium">Scoped Stock</th>
                  <th className="py-3 px-4 text-right font-medium">Price</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.slice(0, 50).map((prod) => {
                  const pVars = variantsByProduct.get(prod.id) ?? [];
                  const totalAvail = pVars.reduce(
                    (sum, v) => sum + (stockByVariant.get(v.id) ?? 0),
                    0,
                  );
                  const cat = categoryById.get(prod.categoryId);
                  return (
                    <tr key={prod.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-stone-900">
                          {locale === 'bn' ? prod.nameBn : prod.nameEn}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {prod.brand} · {prod.fabric}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-stone-600">
                        {cat ? (locale === 'bn' ? cat.nameBn : cat.nameEn) : prod.categoryId}
                      </td>
                      <td className="py-3 px-4 text-right text-stone-700">
                        {formatCount(pVars.length)}
                      </td>
                      <td className="py-3 px-4 text-right font-medium text-stone-900">
                        {formatCount(totalAvail)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="font-semibold text-stone-900">
                          {formatPrice(prod.discountPricePoisha ?? prod.basePricePoisha)}
                        </span>
                        {prod.discountPricePoisha !== null && (
                          <span className="block text-[11px] text-stone-400 line-through">
                            {formatPrice(prod.basePricePoisha)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            prod.isPublished ? 'text-teal-700' : 'text-amber-700'
                          }`}
                        >
                          {prod.isPublished
                            ? dict.backoffice.catalogView.published
                            : dict.backoffice.catalogView.draft}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openQuoteModal(prod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <MessageSquareShare className="w-3 h-3" />
                            {dict.backoffice.catalogView.fcommerceQuote}
                          </button>
                          {canUpdate && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(prod)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" />
                                {dict.backoffice.catalogView.editProduct}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === prod.id}
                                onClick={() => void handleTogglePublish(prod)}
                                aria-label={`Toggle publish for ${prod.nameEn}`}
                                className="p-1.5 text-stone-600 hover:text-stone-900 border border-stone-200 rounded-md hover:bg-stone-100 cursor-pointer disabled:opacity-50"
                              >
                                {prod.isPublished ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-prod-title"
          onClick={() => setEditingProduct(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-mono text-teal-700">{editingProduct.slug}</p>
                <h2 id="edit-prod-title" className="text-base font-semibold text-stone-900">
                  Edit Product Pricing & Details
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                aria-label="Close edit product"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              {formErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {formErr}
                </p>
              )}

              <div>
                <label htmlFor="edit-prod-name" className="block text-xs font-medium text-stone-700 mb-1">
                  Product Name (EN)
                </label>
                <input
                  id="edit-prod-name"
                  type="text"
                  value={editNameEn}
                  onChange={(e) => setEditNameEn(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="edit-prod-name-bn" className="block text-xs font-medium text-stone-700 mb-1">
                  Product Name (BN)
                </label>
                <input
                  id="edit-prod-name-bn"
                  type="text"
                  value={editNameBn}
                  onChange={(e) => setEditNameBn(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-base-bdt" className="block text-xs font-medium text-stone-700 mb-1">
                    Base Price (BDT)
                  </label>
                  <input
                    id="edit-base-bdt"
                    type="number"
                    value={editBaseBdt}
                    onChange={(e) => setEditBaseBdt(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-disc-bdt" className="block text-xs font-medium text-stone-700 mb-1">
                    Sale Price (BDT, optional)
                  </label>
                  <input
                    id="edit-disc-bdt"
                    type="number"
                    value={editDiscountBdt}
                    onChange={(e) => setEditDiscountBdt(e.target.value)}
                    placeholder="None"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-fabric" className="block text-xs font-medium text-stone-700 mb-1">
                  Fabric
                </label>
                <input
                  id="edit-fabric"
                  type="text"
                  value={editFabric}
                  onChange={(e) => setEditFabric(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="edit-tags" className="block text-xs font-medium text-stone-700 mb-1">
                  Tags (comma separated)
                </label>
                <input
                  id="edit-tags"
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingProduct.id}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {dict.backoffice.catalogView.saveProduct}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-prod-title"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <h2 id="create-prod-title" className="text-base font-semibold text-stone-900">
                {dict.backoffice.catalogView.addProduct}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close new product modal"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3.5">
              {formErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {formErr}
                </p>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-prod-en" className="block text-xs font-medium text-stone-700 mb-1">
                    Product Name (EN)
                  </label>
                  <input
                    id="new-prod-en"
                    type="text"
                    required
                    value={newNameEn}
                    onChange={(e) => setNewNameEn(e.target.value)}
                    placeholder="Tangail Handloom Panjabi"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="new-prod-bn" className="block text-xs font-medium text-stone-700 mb-1">
                    Product Name (BN)
                  </label>
                  <input
                    id="new-prod-bn"
                    type="text"
                    value={newNameBn}
                    onChange={(e) => setNewNameBn(e.target.value)}
                    placeholder="টাঙ্গাইল হ্যান্ডলুম পাঞ্জাবি"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-prod-cat" className="block text-xs font-medium text-stone-700 mb-1">
                    Category
                  </label>
                  <select
                    id="new-prod-cat"
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  >
                    {leafCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="new-prod-slug" className="block text-xs font-medium text-stone-700 mb-1">
                    URL Slug (auto if blank)
                  </label>
                  <input
                    id="new-prod-slug"
                    type="text"
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value)}
                    placeholder="tangail-handloom-panjabi"
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-prod-brand" className="block text-xs font-medium text-stone-700 mb-1">
                    Brand
                  </label>
                  <input
                    id="new-prod-brand"
                    type="text"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="new-prod-fabric" className="block text-xs font-medium text-stone-700 mb-1">
                    Fabric
                  </label>
                  <input
                    id="new-prod-fabric"
                    type="text"
                    value={newFabric}
                    onChange={(e) => setNewFabric(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="new-base-bdt" className="block text-xs font-medium text-stone-700 mb-1">
                    Price (BDT)
                  </label>
                  <input
                    id="new-base-bdt"
                    type="number"
                    value={newBaseBdt}
                    onChange={(e) => setNewBaseBdt(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="new-disc-bdt" className="block text-xs font-medium text-stone-700 mb-1">
                    Sale (BDT)
                  </label>
                  <input
                    id="new-disc-bdt"
                    type="number"
                    value={newDiscountBdt}
                    onChange={(e) => setNewDiscountBdt(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="new-init-stock" className="block text-xs font-medium text-stone-700 mb-1">
                    Stock / Outlet
                  </label>
                  <input
                    id="new-init-stock"
                    type="number"
                    value={newInitialStock}
                    onChange={(e) => setNewInitialStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-stone-700 mb-1.5">
                  Variant Colors
                </span>
                <div className="flex flex-wrap gap-2">
                  {CATALOG_COLOR_FILTERS.map((c) => {
                    const checked = newColors.includes(c.name);
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() =>
                          setNewColors((prev) =>
                            checked ? prev.filter((n) => n !== c.name) : [...prev, c.name],
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                          checked
                            ? 'bg-teal-50 border-teal-700 text-teal-900 font-medium'
                            : 'bg-white border-stone-300 text-stone-700'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-stone-300"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="new-sizes" className="block text-xs font-medium text-stone-700 mb-1">
                  Sizes (comma separated)
                </label>
                <input
                  id="new-sizes"
                  type="text"
                  value={newSizesText}
                  onChange={(e) => setNewSizesText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'creating'}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {dict.backoffice.catalogView.createProduct}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {quoteProduct && activeQuotePayload && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fcommerce-quote-title"
          onClick={() => setQuoteProduct(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-medium text-teal-700">F-Commerce Variant Deep-Link</p>
                <h2 id="fcommerce-quote-title" className="text-base font-semibold text-stone-900">
                  {quoteProduct.nameEn}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQuoteProduct(null)}
                aria-label="Close quote generator"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label htmlFor="quote-variant-sel" className="block text-xs font-medium text-stone-700 mb-1">
                Select Color & Size Variant
              </label>
              <select
                id="quote-variant-sel"
                value={quoteVariantId}
                onChange={(e) => setQuoteVariantId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
              >
                {(variantsByProduct.get(quoteProduct.id) ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.colorName} / {v.size} · {v.sku} ({formatCount(stockByVariant.get(v.id) ?? 0)} ready)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-stone-700">
                WhatsApp / Messenger Customer Reply
              </span>
              <pre className="text-xs bg-stone-50 border border-stone-200 rounded-lg p-3 whitespace-pre-wrap font-sans text-stone-800">
                {activeQuotePayload.message}
              </pre>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyText(activeQuotePayload.shareUrl, 'url')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
              >
                {copiedQuote === 'url' ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedQuote === 'url' ? 'Link Copied' : 'Copy Variant Link'}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyText(activeQuotePayload.message, 'msg')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {copiedQuote === 'msg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedQuote === 'msg' ? 'Quote Copied' : 'Copy WhatsApp Quote'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
