/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { StockAdjustmentSchema } from '../../shared/schemas/domain';
import type {
  InventoryItem,
  Outlet,
  Product,
  StockMovement,
  Variant,
} from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';

interface BackOfficeInventoryViewProps {
  inventory: InventoryItem[];
  movements: StockMovement[];
  outlets: Outlet[];
  products: Product[];
  variants: Variant[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeInventoryView({
  inventory,
  movements,
  outlets,
  products,
  variants,
  onRefresh,
  onError,
}: BackOfficeInventoryViewProps) {
  const { session, handleApiError } = useAuth();
  const { locale, dict, formatCount } = useI18n();
  const canAdjust = useCan('inventory:adjust');

  const [subTab, setSubTab] = useState<'stock' | 'ledger'>('stock');
  const [query, setQuery] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<{
    row: InventoryItem;
    variant: Variant | undefined;
    product: Product | undefined;
  } | null>(null);
  const [deltaStr, setDeltaStr] = useState('5');
  const [reason, setReason] = useState<'stock_in' | 'correction' | 'damage' | 'return'>('stock_in');
  const [note, setNote] = useState('');
  const [adjustErr, setAdjustErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEscapeKey(Boolean(adjustTarget), () => setAdjustTarget(null));

  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const outletById = useMemo(
    () => new Map(outlets.map((o) => [o.id, locale === 'bn' ? o.nameBn : o.nameEn])),
    [outlets, locale],
  );

  const filteredStock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory.filter((row) => {
      const available = Math.max(0, row.onHand - row.reserved);
      if (lowStockOnly && available > row.reorderLevel) return false;
      if (!q) return true;
      const v = variantById.get(row.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      return (
        v?.sku.toLowerCase().includes(q) ||
        v?.colorName.toLowerCase().includes(q) ||
        p?.nameEn.toLowerCase().includes(q) ||
        p?.nameBn.toLowerCase().includes(q)
      );
    });
  }, [inventory, query, lowStockOnly, variantById, productById]);

  const filteredMovements = useMemo(() => {
    const q = query.trim().toLowerCase();
    return movements.filter((m) => {
      if (!q) return true;
      const v = variantById.get(m.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      return (
        v?.sku.toLowerCase().includes(q) ||
        p?.nameEn.toLowerCase().includes(q) ||
        m.referenceId.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
      );
    });
  }, [movements, query, variantById, productById]);

  if (!session) return null;

  async function handleAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    if (!session || !adjustTarget) return;
    setAdjustErr(null);

    const parsed = StockAdjustmentSchema.safeParse({
      variantId: adjustTarget.row.variantId,
      outletId: adjustTarget.row.outletId,
      delta: Number(deltaStr),
      reason,
      note,
    });
    if (!parsed.success) {
      const key = parsed.error.issues[0].message.replace('validation.', '');
      setAdjustErr((dict.validation as Record<string, string>)[key] ?? parsed.error.issues[0].message);
      return;
    }

    setSubmitting(true);
    try {
      await repositories.inventory.adjust(session, parsed.data);
      setAdjustTarget(null);
      setNote('');
      await onRefresh();
    } catch (err) {
      const msg = handleApiError(err);
      setAdjustErr(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.inventoryView.title}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {formatCount(inventory.length)} variant rows · {formatCount(movements.length)} ledger entries
          </p>
        </div>

        <div className="inline-flex p-1 bg-stone-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              subTab === 'stock'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {dict.backoffice.inventoryView.stockTab}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              subTab === 'ledger'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {dict.backoffice.inventoryView.ledgerTab}
          </button>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={dict.backoffice.inventoryView.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.backoffice.inventoryView.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        {subTab === 'stock' && (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="rounded border-stone-300 text-teal-700 focus:ring-teal-700"
            />
            <span>{dict.backoffice.inventoryView.lowStockOnly}</span>
          </label>
        )}
      </div>

      {subTab === 'stock' ? (
        filteredStock.length === 0 ? (
          <EmptyState
            title="No inventory rows match"
            body="Clear your search filter or disable the low-stock toggle."
          />
        ) : (
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-3 px-4 font-medium">SKU</th>
                    <th className="py-3 px-4 font-medium">Product · Variant</th>
                    <th className="py-3 px-4 font-medium">Outlet</th>
                    <th className="py-3 px-4 text-right font-medium">On Hand</th>
                    <th className="py-3 px-4 text-right font-medium">Reserved</th>
                    <th className="py-3 px-4 text-right font-medium">Available</th>
                    <th className="py-3 px-4 text-right font-medium">Status</th>
                    {canAdjust && <th className="py-3 px-4 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredStock.slice(0, 50).map((row) => {
                    const variant = variantById.get(row.variantId);
                    const product = variant ? productById.get(variant.productId) : undefined;
                    const available = Math.max(0, row.onHand - row.reserved);
                    const isOut = available === 0;
                    const isLow = !isOut && available <= row.reorderLevel;

                    return (
                      <tr key={`${row.variantId}-${row.outletId}`} className="hover:bg-stone-50/70">
                        <td className="py-2.5 px-4 font-mono text-stone-900">
                          {variant?.sku ?? row.variantId}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-stone-900">
                            {locale === 'bn' ? product?.nameBn : product?.nameEn}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {variant?.colorName} · {variant?.size}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-stone-600">
                          {outletById.get(row.outletId) ?? row.outletId}
                        </td>
                        <td className="py-2.5 px-4 text-right text-stone-800">
                          {formatCount(row.onHand)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-stone-600">
                          {formatCount(row.reserved)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-stone-900">
                          {formatCount(available)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-medium">
                          {isOut ? (
                            <span className="text-rose-700">{dict.storefront.outOfStock}</span>
                          ) : isLow ? (
                            <span className="text-amber-700">Low (≤{formatCount(row.reorderLevel)})</span>
                          ) : (
                            <span className="text-teal-700">{dict.storefront.inStock}</span>
                          )}
                        </td>
                        {canAdjust && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustErr(null);
                                setDeltaStr('5');
                                setReason('stock_in');
                                setNote('');
                                setAdjustTarget({ row, variant, product });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              {dict.backoffice.inventoryView.adjustBtn}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">SKU</th>
                  <th className="py-3 px-4 font-medium">Outlet</th>
                  <th className="py-3 px-4 font-medium">Reason</th>
                  <th className="py-3 px-4 text-right font-medium">Movement</th>
                  <th className="py-3 px-4 font-medium">Reference / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredMovements.slice(0, 50).map((mov) => {
                  const variant = variantById.get(mov.variantId);
                  return (
                    <tr key={mov.id} className="hover:bg-stone-50/70">
                      <td className="py-2.5 px-4 text-stone-600">
                        {new Date(mov.createdAt).toLocaleString('en-GB')}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-stone-900">
                        {variant?.sku ?? mov.variantId}
                      </td>
                      <td className="py-2.5 px-4 text-stone-600">
                        {outletById.get(mov.outletId) ?? mov.outletId}
                      </td>
                      <td className="py-2.5 px-4 capitalize font-medium text-stone-800">
                        {mov.reason.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">
                        {formatCount(mov.beforeOnHand)}{' '}
                        <span className={mov.delta >= 0 ? 'text-teal-700 font-semibold' : 'text-rose-700 font-semibold'}>
                          ({mov.delta >= 0 ? `+${mov.delta}` : mov.delta})
                        </span>{' '}
                        → {formatCount(mov.afterOnHand)}
                      </td>
                      <td className="py-2.5 px-4 text-stone-600 truncate max-w-[220px]">
                        {mov.referenceId}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-stock-title"
          onClick={() => setAdjustTarget(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-mono text-teal-700">
                  {adjustTarget.variant?.sku ?? adjustTarget.row.variantId}
                </p>
                <h2 id="adjust-stock-title" className="text-base font-semibold text-stone-900">
                  {dict.backoffice.inventoryView.adjustTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Close stock adjustment"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} className="space-y-4">
              {adjustErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {adjustErr}
                </p>
              )}

              <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg p-3 tabular-nums">
                <p className="font-medium text-stone-900">
                  {adjustTarget.product?.nameEn} ({adjustTarget.variant?.colorName}/
                  {adjustTarget.variant?.size})
                </p>
                <p className="mt-1">
                  Outlet: {outletById.get(adjustTarget.row.outletId)} · On Hand:{' '}
                  {formatCount(adjustTarget.row.onHand)} · Reserved:{' '}
                  {formatCount(adjustTarget.row.reserved)}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adj-reason" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.inventoryView.reasonLabel}
                  </label>
                  <select
                    id="adj-reason"
                    value={reason}
                    onChange={(e) =>
                      setReason(e.target.value as 'stock_in' | 'correction' | 'damage' | 'return')
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  >
                    <option value="stock_in">Stock In (+)</option>
                    <option value="return">Customer Return (+)</option>
                    <option value="correction">Cycle Count Correction</option>
                    <option value="damage">Damaged / Shrinkage (-)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="adj-delta" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.inventoryView.deltaLabel}
                  </label>
                  <input
                    id="adj-delta"
                    type="number"
                    value={deltaStr}
                    onChange={(e) => setDeltaStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adj-note" className="block text-xs font-medium text-stone-700 mb-1">
                  {dict.backoffice.inventoryView.noteLabel}
                </label>
                <input
                  id="adj-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Dhaka warehouse batch #44"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {dict.backoffice.inventoryView.saveAdjustment}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
