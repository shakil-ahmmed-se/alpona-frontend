/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Eye, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { Customer, Order } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';

interface BackOfficeCustomersViewProps {
  customers: Customer[];
  orders: Order[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeCustomersView({
  customers,
  orders,
  onRefresh,
  onError,
}: BackOfficeCustomersViewProps) {
  const { session, handleApiError } = useAuth();
  const { dict, formatPrice, formatCount } = useI18n();

  const canUpdateCustomer = useCan('customer:update');
  const canBlockCustomer = useCan('customer:block');

  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'cod_watch' | 'blocked'>('all');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drawerMsg, setDrawerMsg] = useState<string | null>(null);

  const orderCountByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      map.set(o.customerId, (map.get(o.customerId) ?? 0) + 1);
    }
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (riskFilter === 'cod_watch' && c.codFailedCount < 2) return false;
      if (riskFilter === 'blocked' && !c.isBlocked) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [customers, query, riskFilter]);

  const selectedOrders = useMemo(() => {
    if (!selected) return [];
    return orders.filter((o) => o.customerId === selected.id).slice(0, 10);
  }, [selected, orders]);

  useEscapeKey(Boolean(selected), () => setSelected(null));

  if (!session) return null;

  function openCustomer(cust: Customer) {
    setSelected(cust);
    setNotesInput(cust.notes);
    setTagsInput(cust.tags.join(', '));
    setBlockReason(cust.blockReason ?? 'Repeated COD delivery failures');
    setDrawerMsg(null);
  }

  async function handleSaveNotes(e: FormEvent) {
    e.preventDefault();
    if (!session || !selected) return;
    setBusyId(selected.id);
    setDrawerMsg(null);
    try {
      const updated = await repositories.customers.updateProfile(session, selected.id, {
        notes: notesInput.trim(),
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setSelected(updated);
      setDrawerMsg('CRM notes and tags updated.');
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleBlock(cust: Customer) {
    if (!session) return;
    setBusyId(cust.id);
    setDrawerMsg(null);
    try {
      const nextBlocked = !cust.isBlocked;
      const reason = nextBlocked ? blockReason.trim() || 'Policy restriction' : null;
      const updated = await repositories.customers.setBlocked(session, cust.id, nextBlocked, reason);
      if (selected?.id === cust.id) setSelected(updated);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">
          {dict.backoffice.customersView.title}
        </h1>
        <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
          {formatCount(customers.length)} profiles ·{' '}
          {formatCount(customers.filter((c) => c.codFailedCount >= 2).length)} COD watch ·{' '}
          {formatCount(customers.filter((c) => c.isBlocked).length)} blocked
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={dict.backoffice.customersView.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.backoffice.customersView.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="inline-flex p-1 bg-stone-100 rounded-lg">
          {(
            [
              ['all', dict.backoffice.customersView.allCustomers],
              ['cod_watch', dict.backoffice.customersView.codWatch],
              ['blocked', dict.backoffice.customersView.blockedOnly],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRiskFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                riskFilter === id
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No customers match"
          body="Adjust your search query or risk filter."
        />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Tags</th>
                  <th className="py-3 px-4 text-right font-medium">Scoped Orders</th>
                  <th className="py-3 px-4 text-right font-medium">Lifetime Value</th>
                  <th className="py-3 px-4 text-right font-medium">COD Fails</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((cust) => (
                  <tr key={cust.id} className="hover:bg-stone-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-stone-900">{cust.name}</p>
                      <p className="font-mono text-[11px] text-stone-500">{cust.phone}</p>
                    </td>
                    <td className="py-3 px-4 text-stone-600">
                      {cust.tags.length > 0 ? cust.tags.join(' · ') : '—'}
                    </td>
                    <td className="py-3 px-4 text-right text-stone-700">
                      {formatCount(orderCountByCustomer.get(cust.id) ?? 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-stone-900">
                      {formatPrice(cust.lifetimeValuePoisha)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`font-semibold ${
                          cust.codFailedCount >= 2 ? 'text-rose-700' : 'text-stone-700'
                        }`}
                      >
                        {formatCount(cust.codFailedCount)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {cust.isBlocked ? (
                        <span className="font-medium text-rose-700">Blocked</span>
                      ) : cust.codFailedCount >= 2 ? (
                        <span className="font-medium text-amber-700">COD Restricted</span>
                      ) : (
                        <span className="font-medium text-teal-700">Good Standing</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openCustomer(cust)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3 h-3" />
                        {dict.backoffice.customersView.inspect}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crm-drawer-title"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-lg w-full p-6 space-y-5 shadow-xl my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-mono text-teal-700">{selected.phone}</p>
                <h2 id="crm-drawer-title" className="text-base font-semibold text-stone-900">
                  {selected.name}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                  LTV {formatPrice(selected.lifetimeValuePoisha)} · COD Fails{' '}
                  {formatCount(selected.codFailedCount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close customer profile"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawerMsg && (
              <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg p-2.5">
                {drawerMsg}
              </p>
            )}

            <form onSubmit={handleSaveNotes} className="space-y-3">
              <div>
                <label htmlFor="crm-tags" className="block text-xs font-medium text-stone-700 mb-1">
                  Tags (comma separated)
                </label>
                <input
                  id="crm-tags"
                  type="text"
                  disabled={!canUpdateCustomer}
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg disabled:bg-stone-100"
                />
              </div>

              <div>
                <label htmlFor="crm-notes" className="block text-xs font-medium text-stone-700 mb-1">
                  CRM Notes
                </label>
                <textarea
                  id="crm-notes"
                  rows={2}
                  disabled={!canUpdateCustomer}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg disabled:bg-stone-100"
                />
              </div>

              {canUpdateCustomer && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busyId === selected.id}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {dict.backoffice.customersView.saveNotes}
                  </button>
                </div>
              )}
            </form>

            {canBlockCustomer && (
              <div className="pt-3 border-t border-stone-200 space-y-2.5">
                {!selected.isBlocked && (
                  <div>
                    <label htmlFor="crm-block-reason" className="block text-xs font-medium text-stone-700 mb-1">
                      Block Reason
                    </label>
                    <input
                      id="crm-block-reason"
                      type="text"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                    />
                  </div>
                )}
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => void handleToggleBlock(selected)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    selected.isBlocked
                      ? 'text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100'
                      : 'text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  {selected.isBlocked ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {dict.backoffice.customersView.unblockBtn}
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {dict.backoffice.customersView.blockBtn}
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-stone-200 space-y-2">
              <h3 className="text-xs font-semibold text-stone-900">Recent Scoped Orders</h3>
              {selectedOrders.length === 0 ? (
                <p className="text-xs text-stone-500">No orders in current outlet scope.</p>
              ) : (
                <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg text-xs tabular-nums">
                  {selectedOrders.map((ord) => (
                    <div key={ord.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-medium text-stone-900">{ord.orderNumber}</span>
                        <span className="text-stone-500 ml-2 capitalize">
                          {ord.channel} · {ord.fulfillmentStatus}
                        </span>
                      </div>
                      <span className="font-semibold text-stone-900">
                        {formatPrice(ord.grandTotalPoisha)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
