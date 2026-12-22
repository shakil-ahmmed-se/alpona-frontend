/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, Plus, X } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { StockTransferCreateSchema } from '../../shared/schemas/domain';
import {
  StockTransferStatus,
  type Outlet,
  type Product,
  type StockTransfer,
  type Variant,
} from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { can } from '../auth-rbac/permissions';

interface BackOfficeTransfersViewProps {
  transfers: StockTransfer[];
  outlets: Outlet[];
  products: Product[];
  variants: Variant[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeTransfersView({
  transfers,
  outlets,
  products,
  variants,
  onRefresh,
  onError,
}: BackOfficeTransfersViewProps) {
  const { session, handleApiError } = useAuth();
  const { locale, dict, formatCount } = useI18n();

  const [modalOpen, setModalOpen] = useState(false);
  const [fromOutletId, setFromOutletId] = useState(outlets[0]?.id ?? 'out-dhn');
  const [toOutletId, setToOutletId] = useState(outlets[1]?.id ?? 'out-utr');
  const [variantId, setVariantId] = useState(variants[0]?.id ?? '');
  const [qtyStr, setQtyStr] = useState('2');
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const outletById = useMemo(
    () => new Map(outlets.map((o) => [o.id, locale === 'bn' ? o.nameBn : o.nameEn])),
    [outlets, locale],
  );
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  if (!session) return null;

  async function handleCreateTransfer(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setFormErr(null);

    const parsed = StockTransferCreateSchema.safeParse({
      fromOutletId,
      toOutletId,
      notes,
      items: [{ variantId, qty: Number(qtyStr) }],
    });
    if (!parsed.success) {
      const key = parsed.error.issues[0].message.replace('validation.', '');
      setFormErr((dict.validation as Record<string, string>)[key] ?? parsed.error.issues[0].message);
      return;
    }

    setBusyId('create');
    try {
      await repositories.inventory.requestTransfer(session, parsed.data);
      setModalOpen(false);
      setNotes('');
      await onRefresh();
    } catch (err) {
      const msg = handleApiError(err);
      setFormErr(msg);
      onError(msg);
    } finally {
      setBusyId(null);
    }
  }

  async function handleTransition(transferId: string, nextStatus: StockTransferStatus) {
    if (!session) return;
    setBusyId(transferId);
    try {
      await repositories.inventory.transitionTransfer(session, transferId, nextStatus);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {dict.backoffice.transfersView.title}
          </h1>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {formatCount(transfers.length)} inter-outlet transfer requests
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormErr(null);
            setVariantId(variants[0]?.id ?? '');
            setFromOutletId(outlets[0]?.id ?? 'out-dhn');
            setToOutletId(outlets[1]?.id ?? 'out-utr');
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {dict.backoffice.transfersView.requestBtn}
        </button>
      </div>

      {transfers.length === 0 ? (
        <EmptyState
          title="No stock transfers yet"
          body="Request a stock transfer when an outlet needs replenishment from another branch."
        />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Transfer #</th>
                  <th className="py-3 px-4 font-medium">Route</th>
                  <th className="py-3 px-4 font-medium">Items</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Notes</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {transfers.map((trf) => {
                  const canDispatch = can(session.user, 'inventory:transfer:approve', {
                    outletId: trf.fromOutletId,
                  });
                  const canReceive = can(session.user, 'inventory:transfer:approve', {
                    outletId: trf.toOutletId,
                  });
                  const isBusy = busyId === trf.id;

                  return (
                    <tr key={trf.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-stone-900">
                        {trf.transferNumber}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 text-stone-800">
                          {outletById.get(trf.fromOutletId) ?? trf.fromOutletId}
                          <ArrowRight className="w-3 h-3 text-stone-400" />
                          {outletById.get(trf.toOutletId) ?? trf.toOutletId}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {trf.items.map((item) => {
                          const v = variantById.get(item.variantId);
                          const p = v ? productById.get(v.productId) : undefined;
                          return (
                            <p key={item.variantId} className="text-stone-700">
                              <span className="font-mono">{v?.sku ?? item.variantId}</span>{' '}
                              {p ? `· ${p.nameEn}` : ''} × {formatCount(item.qty)}
                            </p>
                          );
                        })}
                      </td>
                      <td className="py-3 px-4 capitalize font-medium">
                        <span
                          className={
                            trf.status === StockTransferStatus.Received
                              ? 'text-teal-700'
                              : trf.status === StockTransferStatus.Rejected
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }
                        >
                          {trf.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-stone-600 max-w-[200px] truncate">
                        {trf.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {(trf.status === StockTransferStatus.Requested ||
                            trf.status === StockTransferStatus.Approved) &&
                            canDispatch && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleTransition(trf.id, StockTransferStatus.InTransit)
                                  }
                                  className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  {dict.backoffice.transfersView.dispatchBtn}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleTransition(trf.id, StockTransferStatus.Rejected)
                                  }
                                  className="px-2.5 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md cursor-pointer"
                                >
                                  {dict.backoffice.transfersView.rejectBtn}
                                </button>
                              </>
                            )}
                          {trf.status === StockTransferStatus.InTransit && canReceive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTransition(trf.id, StockTransferStatus.Received)
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              {dict.backoffice.transfersView.receiveBtn}
                            </button>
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

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <h2 id="transfer-modal-title" className="text-base font-semibold text-stone-900">
                {dict.backoffice.transfersView.requestBtn}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close transfer modal"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTransfer} className="space-y-4">
              {formErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {formErr}
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="trf-from" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.transfersView.fromOutlet}
                  </label>
                  <select
                    id="trf-from"
                    value={fromOutletId}
                    onChange={(e) => setFromOutletId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {locale === 'bn' ? o.nameBn : o.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-to" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.transfersView.toOutlet}
                  </label>
                  <select
                    id="trf-to"
                    value={toOutletId}
                    onChange={(e) => setToOutletId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {locale === 'bn' ? o.nameBn : o.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="trf-variant" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.transfersView.variantLabel}
                  </label>
                  <select
                    id="trf-variant"
                    value={variantId}
                    onChange={(e) => setVariantId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                  >
                    {variants.slice(0, 40).map((v) => {
                      const p = productById.get(v.productId);
                      return (
                        <option key={v.id} value={v.id}>
                          {v.sku} — {p?.nameEn} ({v.colorName}/{v.size})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="trf-qty" className="block text-xs font-medium text-stone-700 mb-1">
                    {dict.backoffice.transfersView.qtyLabel}
                  </label>
                  <input
                    id="trf-qty"
                    type="number"
                    min={1}
                    value={qtyStr}
                    onChange={(e) => setQtyStr(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="trf-notes" className="block text-xs font-medium text-stone-700 mb-1">
                  {dict.backoffice.transfersView.notesLabel}
                </label>
                <input
                  id="trf-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Urgent size M stock balance"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'create'}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {dict.backoffice.transfersView.submitTransfer}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
