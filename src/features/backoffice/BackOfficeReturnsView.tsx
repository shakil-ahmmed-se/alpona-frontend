/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import {
  RETURN_REQUEST_STATUSES,
  type ReturnRequest,
  type ReturnRequestStatus,
} from '../../shared/types/domain';
import { getReturnStatusLabel, getReturnTypeLabel } from '../returns/returnLabels';
import { allowedNextReturnStatuses, isTerminalReturnStatus } from '../returns/returnWorkflow';

function extractErrorMessage(err: unknown): string {
  return err instanceof Error
    ? err.message.replace(/^API \d+:\s*/, '')
    : 'Something went wrong. Please try again.';
}

const STATUS_BADGE: Record<ReturnRequestStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  UNDER_REVIEW: 'bg-blue-50 text-blue-800 border-blue-200',
  APPROVED: 'bg-teal-50 text-teal-800 border-teal-200',
  REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
  PICKUP_SCHEDULED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  RECEIVED: 'bg-teal-50 text-teal-800 border-teal-200',
  REFUND_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  REFUNDED: 'bg-teal-50 text-teal-800 border-teal-200',
  EXCHANGE_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  EXCHANGED: 'bg-teal-50 text-teal-800 border-teal-200',
  CANCELLED: 'bg-stone-100 text-stone-600 border-stone-200',
};

export function BackOfficeReturnsView() {
  const { locale, formatCount } = useI18n();
  const { session, handleApiError } = useAuth();
  const [rows, setRows] = useState<ReturnRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | ReturnRequestStatus>('ALL');
  const [statusDrafts, setStatusDrafts] = useState<Record<string, ReturnRequestStatus | ''>>({});
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const list = await repositories.returns.list(session);
      setRows(list);
    } catch (err) {
      setError(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [session, handleApiError]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const map: Partial<Record<ReturnRequestStatus, number>> = {};
    for (const row of rows) {
      map[row.status] = (map[row.status] ?? 0) + 1;
    }
    return map;
  }, [rows]);

  const visibleRows = useMemo(
    () => (filter === 'ALL' ? rows : rows.filter((row) => row.status === filter)),
    [rows, filter],
  );

  const handleApply = async (row: ReturnRequest) => {
    if (!session) return;
    const nextStatus = statusDrafts[row.id];
    if (!nextStatus) {
      setError(
        locale === 'bn'
          ? 'প্রথমে পরবর্তী স্ট্যাটাস নির্বাচন করুন।'
          : 'Select the next status before updating.',
      );
      return;
    }
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      const notes = notesDrafts[row.id] ?? row.adminNotes ?? '';
      const updated = await repositories.returns.updateStatus(
        session,
        row.id,
        nextStatus,
        notes.trim() ? notes.trim() : undefined,
      );
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setStatusDrafts((prev) => ({ ...prev, [row.id]: '' }));
      setNotesDrafts((prev) => ({ ...prev, [row.id]: updated.adminNotes ?? '' }));
      setNotice(
        `${updated.orderNumber ?? updated.id} · ${getReturnStatusLabel(updated.status, locale)}`,
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
            {locale === 'bn' ? 'রিটার্ন ও এক্সচেঞ্জ' : 'Returns & Exchanges'}
          </h1>
          <p className="mt-1 text-xs text-secondary">
            {locale === 'bn'
              ? 'ডেলিভারি সম্পন্ন অর্ডারের রিটার্ন ও এক্সচেঞ্জ অনুরোধ পর্যালোচনা করুন এবং ধাপে ধাপে স্ট্যাটাস হালনাগাদ করুন।'
              : 'Review return and exchange requests for delivered orders and progress each request through its workflow.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 disabled:opacity-50 rounded-lg cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {locale === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      {notice && (
        <p
          role="status"
          className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2.5"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5"
        >
          {error}
        </p>
      )}

      <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-stone-900">
              {locale === 'bn' ? 'রিটার্ন অনুরোধসমূহ' : 'Return Requests'} ({formatCount(rows.length)})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="returns-status-filter" className="text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'স্ট্যাটাস' : 'Status'}
            </label>
            <select
              id="returns-status-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'ALL' | ReturnRequestStatus)}
              className="px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
            >
              <option value="ALL">
                {locale === 'bn' ? `সব (${formatCount(rows.length)})` : `All (${formatCount(rows.length)})`}
              </option>
              {RETURN_REQUEST_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {getReturnStatusLabel(status, locale)}
                  {counts[status] ? ` (${formatCount(counts[status] as number)})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn' ? 'রিটার্ন অনুরোধ লোড হচ্ছে…' : 'Loading return requests…'}
          </p>
        ) : visibleRows.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn'
              ? 'এই তালিকায় কোনো রিটার্ন বা এক্সচেঞ্জ অনুরোধ নেই।'
              : 'No return or exchange requests in this view.'}
          </p>
        ) : (
          <div className="space-y-3">
            {visibleRows.map((row) => {
              const nextOptions = allowedNextReturnStatuses(row.type, row.status);
              const terminal = isTerminalReturnStatus(row.status);
              const notesValue = notesDrafts[row.id] ?? row.adminNotes ?? '';
              return (
                <div
                  key={row.id}
                  className="border border-stone-200 rounded-lg p-4 bg-white space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-stone-900">
                        <span className="font-mono text-teal-700">
                          {row.orderNumber ?? row.orderId}
                        </span>{' '}
                        · {row.customerName ?? row.customerId}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {locale === 'bn' ? 'অনুরোধ:' : 'Requested:'}{' '}
                        {new Date(row.createdAt).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-GB')}
                        {row.updatedAt ? (
                          <>
                            {' · '}
                            {locale === 'bn' ? 'হালনাগাদ:' : 'Updated:'}{' '}
                            {new Date(row.updatedAt).toLocaleDateString(
                              locale === 'bn' ? 'bn-BD' : 'en-GB',
                            )}
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          row.type === 'EXCHANGE'
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {getReturnTypeLabel(row.type, locale)}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[row.status]}`}
                      >
                        {getReturnStatusLabel(row.status, locale)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-stone-700 leading-relaxed">{row.reason}</p>
                  {row.adminNotes && !notesDrafts[row.id] && (
                    <p className="text-[11px] text-stone-500">
                      {locale === 'bn' ? 'অ্যাডমিন নোট:' : 'Admin note:'} {row.adminNotes}
                    </p>
                  )}

                  {terminal ? (
                    <p className="text-[11px] text-stone-500">
                      {locale === 'bn'
                        ? 'এই অনুরোধটি সম্পন্ন হয়েছে; আর কোনো স্ট্যাটাস পরিবর্তন নেই।'
                        : 'This request is in a final state; no further status changes are available.'}
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-12 items-end pt-1">
                      <div className="sm:col-span-4 space-y-1">
                        <label
                          htmlFor={`return-next-${row.id}`}
                          className="block text-[11px] font-medium text-stone-600"
                        >
                          {locale === 'bn' ? 'পরবর্তী স্ট্যাটাস' : 'Next status'}
                        </label>
                        <select
                          id={`return-next-${row.id}`}
                          value={statusDrafts[row.id] ?? ''}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [row.id]: e.target.value as ReturnRequestStatus | '',
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                        >
                          <option value="">
                            {locale === 'bn' ? 'নির্বাচন করুন…' : 'Select…'}
                          </option>
                          {nextOptions.map((status) => (
                            <option key={status} value={status}>
                              {getReturnStatusLabel(status, locale)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-6 space-y-1">
                        <label
                          htmlFor={`return-notes-${row.id}`}
                          className="block text-[11px] font-medium text-stone-600"
                        >
                          {locale === 'bn' ? 'অ্যাডমিন নোট (ঐচ্ছিক)' : 'Admin notes (optional)'}
                        </label>
                        <input
                          id={`return-notes-${row.id}`}
                          type="text"
                          maxLength={1000}
                          value={notesValue}
                          onChange={(e) =>
                            setNotesDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))
                          }
                          placeholder={
                            locale === 'bn'
                              ? 'পিকআপের সময় বা রিফান্ড রেফারেন্স…'
                              : 'Pickup window or refund reference…'
                          }
                          className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          disabled={busyId === row.id || !statusDrafts[row.id]}
                          onClick={() => void handleApply(row)}
                          className="btn btn-primary btn-sm w-full"
                        >
                          {busyId === row.id
                            ? locale === 'bn'
                              ? 'সংরক্ষণ…'
                              : 'Saving…'
                            : locale === 'bn'
                              ? 'আপডেট'
                              : 'Update'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
