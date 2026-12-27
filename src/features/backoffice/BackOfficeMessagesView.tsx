/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { can } from '../auth-rbac/permissions';
import { repositories } from '../../services/repositories';
import { subscribeRealtimeEvents } from '../../services/realtime/eventStream';
import {
  CONTACT_MESSAGE_STATUSES,
  Role,
  type AuthContext,
  type ContactAssignee,
  type ContactMessage,
  type ContactMessageAdminFilters,
  type ContactMessageListResult,
  type ContactMessageStatus,
  type Locale,
  type Outlet,
} from '../../shared/types/domain';

const PAGE_SIZE = 20;
const DEFAULT_PAGE_SIZE = 20;
const EMPTY_RESULT: ContactMessageListResult = {
  items: [],
  total: 0,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  totalPages: 0,
  summary: { total: 0, new: 0, inProgress: 0, resolved: 0, closed: 0 },
};

interface FilterState {
  status: ContactMessageStatus | 'ALL';
  branchId: string;
  assignedTo: string;
  query: string;
  from: string;
  to: string;
  page: number;
}

const EMPTY_FILTERS: FilterState = {
  status: 'ALL',
  branchId: '',
  assignedTo: '',
  query: '',
  from: '',
  to: '',
  page: 1,
};

interface BackOfficeMessagesViewProps {
  session: AuthContext;
  outlets: Outlet[];
}

function friendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : '';
  const cleaned = raw.replace(/^API \d+:\s*/i, '').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function formatDate(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatDateTime(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function statusClass(status: ContactMessageStatus): string {
  switch (status) {
    case 'NEW':
      return 'text-info';
    case 'IN_PROGRESS':
      return 'text-warning';
    case 'RESOLVED':
      return 'text-success';
    default:
      return 'text-secondary';
  }
}

function StatusIndicator({
  status,
  label,
  size = 'sm',
}: {
  status: ContactMessageStatus;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium ${statusClass(status)} ${
        size === 'md' ? 'text-sm' : 'text-xs'
      }`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}

function statusLabel(status: ContactMessageStatus, t: Record<string, string>): string {
  switch (status) {
    case 'NEW':
      return t.statusNew;
    case 'IN_PROGRESS':
      return t.statusInProgress;
    case 'RESOLVED':
      return t.statusResolved;
    default:
      return t.statusClosed;
  }
}

function branchLabel(message: ContactMessage, locale: Locale, t: Record<string, string>): string {
  if (!message.branchId) return t.unassignedBranchShort;
  if (locale === 'bn') return message.branchNameBn || message.branchNameEn || message.branchId;
  return message.branchNameEn || message.branchNameBn || message.branchId;
}

export function BackOfficeMessagesView({ session, outlets }: BackOfficeMessagesViewProps) {
  const { locale, dict } = useI18n();
  const t = dict.backoffice.messagesView as unknown as Record<string, string>;
  const canRead = useCan('contact:read');

  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [result, setResult] = useState<ContactMessageListResult>(EMPTY_RESULT);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [assignees, setAssignees] = useState<ContactAssignee[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const isAdmin = session.user.role === Role.Admin;

  useEffect(() => {
    if (!canRead) return;
    return subscribeRealtimeEvents((evt) => {
      if (evt.type === 'contact:created') {
        setReloadKey((k) => k + 1);
      }
    });
  }, [canRead]);

  // Debounce the search box so every keystroke does not hit the API.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = searchInput.trim();
      setFilters((prev) => (prev.query === next ? prev : { ...prev, query: next, page: 1 }));
    }, 350);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);
    const query: ContactMessageAdminFilters = {
      status: filters.status,
      branchId: filters.branchId || undefined,
      assignedTo: filters.assignedTo || undefined,
      query: filters.query || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      page: filters.page,
      pageSize: PAGE_SIZE,
    };
    repositories.contact
      .listAdmin(session, query)
      .then((res) => {
        if (!alive) return;
        setResult(res);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(friendlyError(err, t.errorTitle));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    canRead,
    filters.status,
    filters.branchId,
    filters.assignedTo,
    filters.query,
    filters.from,
    filters.to,
    filters.page,
    reloadKey,
    session.token,
  ]);

  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    repositories.contact
      .listAssignees(session)
      .then((rows) => {
        if (alive) setAssignees(rows);
      })
      .catch(() => {
        if (alive) setAssignees([]);
      });
    return () => {
      alive = false;
    };
  }, [canRead, session.token]);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  const branchOptions = useMemo(
    () =>
      isAdmin ? outlets : outlets.filter((o) => session.user.outletIds.includes(o.id)),
    [isAdmin, outlets, session.user.outletIds],
  );

  const hasActiveFilters =
    filters.status !== 'ALL' ||
    filters.branchId !== '' ||
    filters.assignedTo !== '' ||
    filters.query !== '' ||
    filters.from !== '' ||
    filters.to !== '';

  const clearFilters = () => {
    setSearchInput('');
    setFilters(EMPTY_FILTERS);
  };

  if (!canRead) {
    return (
      <div className="bo-card mx-auto max-w-lg p-8 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center border border-line bg-surface text-secondary">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="font-sans text-xl font-semibold text-primary">{t.unauthorizedTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-secondary">{t.unauthorizedBody}</p>
      </div>
    );
  }

  if (selectedId) {
    return (
      <MessageDetail
        messageId={selectedId}
        session={session}
        outlets={outlets}
        assignees={assignees}
        canUpdate={can(session.user, 'contact:update')}
        canAssign={can(session.user, 'contact:assign')}
        onBack={() => {
          setSelectedId(null);
          refresh();
        }}
        onChanged={refresh}
      />
    );
  }

  const summaryCards: Array<{
    key: string;
    label: string;
    value: number;
    status: ContactMessageStatus | 'ALL';
  }> = [
    { key: 'total', label: t.statTotal, value: result.summary.total, status: 'ALL' },
    { key: 'new', label: t.statNew, value: result.summary.new, status: 'NEW' },
    { key: 'inProgress', label: t.statInProgress, value: result.summary.inProgress, status: 'IN_PROGRESS' },
    { key: 'resolved', label: t.statResolved, value: result.summary.resolved, status: 'RESOLVED' },
    { key: 'closed', label: t.statClosed, value: result.summary.closed, status: 'CLOSED' },
  ];

  const showingFrom = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const showingTo = Math.min(result.total, result.page * result.pageSize);

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="storefront-eyebrow text-wine">{dict.backoffice.messages}</p>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
            {t.title}
          </h1>
          <p className="max-w-2xl text-sm text-secondary">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="btn btn-secondary btn-sm"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          {t.refresh}
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const active = filters.status === card.status;
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setFilters((prev) => ({ ...prev, status: card.status, page: 1 }))
              }
              className={`flex flex-col items-start gap-1 bg-canvas px-4 py-3.5 text-left transition-colors cursor-pointer ${
                active ? 'bg-surface' : 'hover:bg-surface'
              }`}
            >
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-secondary">
                {card.label}
              </span>
              <span className="font-sans text-2xl font-semibold tabular-nums text-primary">
                {card.value}
              </span>
              <span
                className={`h-0.5 w-full ${active ? 'bg-wine' : 'bg-transparent'}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <section aria-label={t.filtersLabel} className="bo-card p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="sm:col-span-2">
            <label htmlFor="msg-search" className="field-label">
              {t.searchLabel}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary"
                aria-hidden="true"
              />
              <input
                id="msg-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="field-input pl-9"
              />
            </div>
          </div>

          <div>
            <label htmlFor="msg-status" className="field-label">
              {t.colStatus}
            </label>
            <select
              id="msg-status"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as ContactMessageStatus | 'ALL',
                  page: 1,
                }))
              }
              className="field-input"
            >
              <option value="ALL">{t.allStatuses}</option>
              {CONTACT_MESSAGE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status, t)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="msg-branch" className="field-label">
              {t.colBranch}
            </label>
            <select
              id="msg-branch"
              value={filters.branchId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, branchId: e.target.value, page: 1 }))
              }
              className="field-input"
            >
              <option value="">{t.allBranches}</option>
              {isAdmin && <option value="UNASSIGNED">{t.unassignedBranch}</option>}
              {branchOptions.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="msg-assignee" className="field-label">
              {t.colAssigned}
            </label>
            <select
              id="msg-assignee"
              value={filters.assignedTo}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, assignedTo: e.target.value, page: 1 }))
              }
              className="field-input"
            >
              <option value="">{t.allAssignees}</option>
              <option value="UNASSIGNED">{t.unassignedAssignee}</option>
              {assignees.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="msg-from" className="field-label">
              {t.fromDate}
            </label>
            <input
              id="msg-from"
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, from: e.target.value, page: 1 }))
              }
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="msg-to" className="field-label">
              {t.toDate}
            </label>
            <input
              id="msg-to"
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, to: e.target.value, page: 1 }))
              }
              className="field-input"
            />
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <span className="text-xs text-secondary">
              {t.showing
                .replace('{from}', String(showingFrom))
                .replace('{to}', String(showingTo))
                .replace('{total}', String(result.total))}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-wine hover:text-wine-deep cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t.clearFilters}
            </button>
          </div>
        )}
      </section>

      {/* Results */}
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 border border-error-line bg-error-soft p-5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-error">{t.errorTitle}</p>
              <p className="text-xs text-error">{loadError}</p>
            </div>
          </div>
          <button type="button" onClick={refresh} className="btn btn-secondary btn-sm">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {dict.actions.retry}
          </button>
        </div>
      ) : loading && result.items.length === 0 ? (
        <div className="bo-card p-4" aria-busy="true" aria-label={t.loading}>
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="grid gap-4 sm:grid-cols-5">
                <div className="h-4 animate-pulse bg-surface-strong sm:col-span-2" />
                <div className="h-4 animate-pulse bg-surface-strong" />
                <div className="h-4 animate-pulse bg-surface-strong" />
                <div className="h-4 animate-pulse bg-surface-strong" />
              </div>
            ))}
          </div>
        </div>
      ) : result.items.length === 0 ? (
        <div className="bo-card px-6 py-14 text-center">
          <p className="font-sans text-base font-medium text-primary">
            {hasActiveFilters ? t.noResults : t.noMessages}
          </p>
          {hasActiveFilters && (
            <button type="button" onClick={clearFilters} className="btn btn-secondary btn-sm mt-4">
              {t.clearFilters}
            </button>
          )}
        </div>
      ) : (
        <div className={`space-y-4 ${loading ? 'opacity-70' : ''}`} aria-busy={loading}>
          {/* Desktop / wide table */}
          <div className="bo-card hidden overflow-hidden xl:block">
            <div className="overflow-x-auto">
              <table className="bo-table" aria-label={t.listLabel}>
                <thead>
                  <tr>
                    <th scope="col">{t.colCustomer}</th>
                    <th scope="col">{t.colSubject}</th>
                    <th scope="col">{t.colBranch}</th>
                    <th scope="col">{t.colSubmitted}</th>
                    <th scope="col">{t.colStatus}</th>
                    <th scope="col">{t.colAssigned}</th>
                    <th scope="col" className="text-right">
                      {t.colActions}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((message) => (
                    <tr key={message.id}>
                      <td className="min-w-[190px]">
                        <p className="font-medium text-primary">{message.name}</p>
                        <p className="mt-0.5 text-xs text-secondary">{message.email}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-secondary">
                          {message.phone || '—'}
                        </p>
                      </td>
                      <td className="max-w-[260px]">
                        <p className="truncate font-medium text-primary" title={message.subject}>
                          {message.subject}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-secondary" title={message.message}>
                          {message.message}
                        </p>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="text-xs text-secondary">
                          {branchLabel(message, locale, t)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs tabular-nums text-secondary">
                        {formatDate(message.createdAt, locale)}
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusIndicator
                          status={message.status}
                          label={statusLabel(message.status, t)}
                        />
                      </td>
                      <td className="whitespace-nowrap text-xs text-secondary">
                        {message.assignedToName || (
                          <span className="text-secondary">{t.notAssigned}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedId(message.id)}
                          className="btn btn-secondary btn-sm"
                        >
                          {t.view}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / tablet cards */}
          <ul className="space-y-3 xl:hidden">
            {result.items.map((message) => (
              <li key={message.id} className="bo-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-primary">{message.subject}</p>
                    <p className="mt-0.5 truncate text-xs text-secondary">
                      {message.name} · {message.email}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-secondary">
                      {message.phone || '—'}
                    </p>
                  </div>
                  <StatusIndicator
                    status={message.status}
                    label={statusLabel(message.status, t)}
                  />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
                  <div>
                    <dt className="text-secondary">{t.colBranch}</dt>
                    <dd className="mt-0.5 text-secondary">
                      {branchLabel(message, locale, t)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-secondary">{t.colSubmitted}</dt>
                    <dd className="mt-0.5 tabular-nums text-secondary">
                      {formatDate(message.createdAt, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-secondary">{t.colAssigned}</dt>
                    <dd className="mt-0.5 text-secondary">
                      {message.assignedToName || t.notAssigned}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedId(message.id)}
                    className="btn btn-secondary btn-sm"
                  >
                    {t.open}
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs tabular-nums text-secondary">
              {t.showing
                .replace('{from}', String(showingFrom))
                .replace('{to}', String(showingTo))
                .replace('{total}', String(result.total))}
            </p>
            {result.totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
                  disabled={filters.page <= 1 || loading}
                  className="btn btn-secondary btn-sm"
                  aria-label={t.previous}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.previous}
                </button>
                <span className="px-1 text-xs tabular-nums text-secondary">
                  {t.pageOf
                    .replace('{page}', String(result.page))
                    .replace('{pages}', String(Math.max(1, result.totalPages)))}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      page: Math.min(Math.max(1, result.totalPages), prev.page + 1),
                    }))
                  }
                  disabled={filters.page >= result.totalPages || loading}
                  className="btn btn-secondary btn-sm"
                  aria-label={t.next}
                >
                  {t.next}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Detail view                                                                */
/* -------------------------------------------------------------------------- */

interface MessageDetailProps {
  messageId: string;
  session: AuthContext;
  outlets: Outlet[];
  assignees: ContactAssignee[];
  canUpdate: boolean;
  canAssign: boolean;
  onBack: () => void;
  onChanged: () => void;
}

function MessageDetail({
  messageId,
  session,
  outlets,
  assignees,
  canUpdate,
  canAssign,
  onBack,
  onChanged,
}: MessageDetailProps) {
  const { locale, dict } = useI18n();
  const t = dict.backoffice.messagesView as unknown as Record<string, string>;

  const [message, setMessage] = useState<ContactMessage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [statusDraft, setStatusDraft] = useState<ContactMessageStatus>('NEW');
  const [assignDraft, setAssignDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState<'status' | 'assign' | 'notes' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const applyMessage = useCallback((next: ContactMessage) => {
    setMessage(next);
    setStatusDraft(next.status);
    setAssignDraft(next.assignedTo ?? '');
    setNotesDraft(next.adminNotes ?? '');
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(null);
    repositories.contact
      .getById(session, messageId)
      .then((row) => {
        if (!alive) return;
        applyMessage(row);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(friendlyError(err, t.errorTitle));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [messageId, reloadKey, session.token, applyMessage]);

  const assignableStaff = useMemo(() => {
    if (!message) return [];
    return assignees.filter((person) => {
      if (message.branchId && !person.outletIds.includes(message.branchId)) return false;
      if (session.user.role !== Role.Admin) {
        return person.outletIds.some((outletId) =>
          session.user.outletIds.includes(outletId),
        );
      }
      return true;
    });
  }, [assignees, message, session.user.outletIds, session.user.role]);

  const runAction = async (
    kind: 'status' | 'assign' | 'notes',
    action: () => Promise<ContactMessage>,
    successText: string,
  ) => {
    if (saving) return;
    setSaving(kind);
    setFeedback(null);
    setActionError(null);
    try {
      const updated = await action();
      applyMessage(updated);
      setFeedback(successText);
      onChanged();
    } catch (err) {
      setActionError(friendlyError(err, dict.trust.messageErrorGeneric));
    } finally {
      setSaving(null);
    }
  };

  const handleStatusSave = () => {
    if (!message) return;
    void runAction(
      'status',
      () => repositories.contact.updateStatus(session, message.id, statusDraft),
      t.statusUpdated,
    );
  };

  const handleAssignSave = () => {
    if (!message) return;
    void runAction(
      'assign',
      () => repositories.contact.assign(session, message.id, assignDraft || null),
      t.assignSaved,
    );
  };

  const handleNotesSave = () => {
    if (!message) return;
    void runAction(
      'notes',
      () => repositories.contact.updateNotes(session, message.id, notesDraft),
      t.notesSaved,
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t.backToList}
        </button>
        {message && (
          <span className="font-mono text-[11px] text-secondary">{message.id}</span>
        )}
      </div>

      {loadError && !message ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 border border-error-line bg-error-soft p-5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-error">{t.errorTitle}</p>
              <p className="text-xs text-error">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="btn btn-secondary btn-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {dict.actions.retry}
          </button>
        </div>
      ) : loading && !message ? (
        <div className="bo-card space-y-4 p-6" aria-busy="true" aria-label={t.loading}>
          <div className="h-6 w-2/5 animate-pulse bg-surface-strong" />
          <div className="h-4 w-3/5 animate-pulse bg-surface-strong" />
          <div className="h-32 w-full animate-pulse bg-surface-strong" />
        </div>
      ) : message ? (
        <>
          <div className="space-y-1 border-b border-line pb-4">
            <p className="storefront-eyebrow text-wine">{t.detailTitle}</p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
                {message.subject}
              </h1>
              <StatusIndicator
                status={message.status}
                label={statusLabel(message.status, t)}
                size="md"
              />
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-error-line bg-error-soft p-3.5 text-xs text-error"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}
          {feedback && (
            <div
              role="status"
              className="border border-success-line bg-success-soft p-3 text-xs font-medium text-success"
            >
              {feedback}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Conversation */}
            <div className="space-y-5 lg:col-span-7 xl:col-span-8">
              <section className="bo-card">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
                  <h2 className="font-sans text-sm font-semibold text-primary">
                    {t.customerInfo}
                  </h2>
                  <span className="text-xs tabular-nums text-secondary">
                    {t.submittedAt}: {formatDateTime(message.createdAt, locale)}
                  </span>
                </header>
                <dl className="grid gap-4 px-5 py-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.08em] text-secondary">
                      {dict.trust.messageName}
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-primary">{message.name}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.08em] text-secondary">
                      {dict.trust.messageEmail}
                    </dt>
                    <dd className="mt-1">
                      <a
                        href={`mailto:${message.email}`}
                        className="inline-flex items-center gap-1.5 break-all text-sm text-wine hover:text-wine-deep"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {message.email}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.08em] text-secondary">
                      {dict.trust.messagePhone}
                    </dt>
                    <dd className="mt-1">
                      {message.phone ? (
                        <a
                          href={`tel:${message.phone}`}
                          className="inline-flex items-center gap-1.5 font-mono text-sm text-primary hover:text-wine"
                        >
                          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {message.phone}
                        </a>
                      ) : (
                        <span className="text-sm text-secondary">—</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.08em] text-secondary">
                      {t.branch}
                    </dt>
                    <dd className="mt-1 flex items-start gap-1.5 text-sm text-primary">
                      <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />
                      <span>{branchLabel(message, locale, t)}</span>
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="bo-card">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
                  <h2 className="font-sans text-sm font-semibold text-primary">
                    {t.messageLabel}
                  </h2>
                  <a href={`mailto:${message.email}`} className="btn btn-secondary btn-sm">
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.replyTo}
                  </a>
                </header>
                <div className="px-5 py-5">
                  <p className="whitespace-pre-line break-words text-sm leading-relaxed text-primary">
                    {message.message}
                  </p>
                </div>
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-5 py-2.5 text-[11px] tabular-nums text-secondary">
                  <span>
                    {t.submittedAt}: {formatDateTime(message.createdAt, locale)}
                  </span>
                  <span>
                    {t.updatedAt}: {formatDateTime(message.updatedAt, locale)}
                  </span>
                </footer>
              </section>
            </div>

            {/* Staff actions */}
            <div className="space-y-5 lg:col-span-5 xl:col-span-4">
              <section className="bo-card p-5 space-y-3">
                <h2 className="font-sans text-sm font-semibold text-primary">{t.statusLabel}</h2>
                <div className="space-y-1.5">
                  <label htmlFor="detail-status" className="field-label">
                    {t.colStatus}
                  </label>
                  <select
                    id="detail-status"
                    value={statusDraft}
                    disabled={!canUpdate || saving !== null}
                    onChange={(e) => setStatusDraft(e.target.value as ContactMessageStatus)}
                    className="field-input"
                  >
                    {CONTACT_MESSAGE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status, t)}
                      </option>
                    ))}
                  </select>
                </div>
                {canUpdate ? (
                  <button
                    type="button"
                    onClick={handleStatusSave}
                    disabled={saving !== null || statusDraft === message.status}
                    className="btn btn-primary btn-sm w-full"
                  >
                    {saving === 'status' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {saving === 'status' ? t.statusSaving : t.updateStatus}
                  </button>
                ) : (
                  <p className="text-[11px] text-secondary">{t.unauthorizedBody}</p>
                )}
              </section>

              <section className="bo-card p-5 space-y-3">
                <h2 className="font-sans text-sm font-semibold text-primary">{t.assignedTo}</h2>
                {canAssign ? (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="detail-assignee" className="field-label">
                        {t.assignLabel}
                      </label>
                      <select
                        id="detail-assignee"
                        value={assignDraft}
                        disabled={saving !== null}
                        onChange={(e) => setAssignDraft(e.target.value)}
                        className="field-input"
                      >
                        <option value="">{t.assignNone}</option>
                        {assignableStaff.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name} · {person.role}
                          </option>
                        ))}
                        {message.assignedTo &&
                          !assignableStaff.some((p) => p.id === message.assignedTo) && (
                            <option value={message.assignedTo}>
                              {message.assignedToName || message.assignedTo}
                            </option>
                          )}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleAssignSave}
                      disabled={saving !== null || assignDraft === (message.assignedTo ?? '')}
                      className="btn btn-secondary btn-sm w-full"
                    >
                      {saving === 'assign' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      {t.assignSave}
                    </button>
                  </>
                ) : (
                  <p className="text-sm text-primary">
                    {message.assignedToName || (
                      <span className="text-secondary">{t.notAssigned}</span>
                    )}
                  </p>
                )}
              </section>

              <section className="bo-card p-5 space-y-3">
                <div className="space-y-1">
                  <h2 className="font-sans text-sm font-semibold text-primary">{t.notesLabel}</h2>
                  <p className="text-[11px] leading-relaxed text-secondary">{t.notesHint}</p>
                </div>
                <label htmlFor="detail-notes" className="sr-only">
                  {t.notesLabel}
                </label>
                <textarea
                  id="detail-notes"
                  rows={5}
                  maxLength={4000}
                  value={notesDraft}
                  disabled={!canUpdate || saving !== null}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder={t.notesPlaceholder}
                  className="field-input resize-y"
                />
                {canUpdate && (
                  <button
                    type="button"
                    onClick={handleNotesSave}
                    disabled={saving !== null || notesDraft.trim() === (message.adminNotes ?? '').trim()}
                    className="btn btn-primary btn-sm w-full"
                  >
                    {saving === 'notes' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {t.saveNotes}
                  </button>
                )}
              </section>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
