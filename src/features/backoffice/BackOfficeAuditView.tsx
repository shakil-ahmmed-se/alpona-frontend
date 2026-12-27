/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { Role, type AuditLog, type Outlet, type User } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/Primitives';

interface BackOfficeAuditViewProps {
  logs: AuditLog[];
  staffUsers: User[];
  outlets: Outlet[];
}

export function BackOfficeAuditView({
  logs,
  staffUsers,
  outlets,
}: BackOfficeAuditViewProps) {
  const { dict, formatCount } = useI18n();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');

  const userById = useMemo(() => new Map(staffUsers.map((u) => [u.id, u.name])), [staffUsers]);
  const outletById = useMemo(() => new Map(outlets.map((o) => [o.id, o.code])), [outlets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (roleFilter !== 'all' && log.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q) ||
        log.entityId.toLowerCase().includes(q) ||
        (log.afterSummary ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, query, roleFilter]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
          {dict.backoffice.auditView.title}
        </h1>
        <p className="mt-1 text-xs tabular-nums text-secondary">
          {formatCount(filtered.length)} recorded entries
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-4 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8 relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={dict.backoffice.auditView.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.backoffice.auditView.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="sm:col-span-4">
          <select
            aria-label="Filter audit logs by actor role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg capitalize"
          >
            <option value="all">All roles</option>
            {[Role.Admin, Role.Manager, Role.Sales].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No audit events match"
          body="Perform back-office updates or clear your search filter."
        />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Actor · Role</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Entity</th>
                  <th className="py-3 px-4 font-medium">Change Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.slice(0, 80).map((log) => (
                  <tr key={log.id} className="hover:bg-stone-50/70">
                    <td className="py-2.5 px-4 text-stone-600 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-GB')}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-stone-900">
                        {log.actorId ? userById.get(log.actorId) ?? log.actorId : 'System'}
                      </p>
                      <p className="text-[11px] text-stone-500 capitalize">
                        {log.actorRole}
                        {log.outletId ? ` · ${outletById.get(log.outletId) ?? log.outletId}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-teal-800 font-medium">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-stone-700">
                      {log.entityType}:{log.entityId}
                    </td>
                    <td className="py-2.5 px-4 text-stone-600">
                      {log.beforeSummary ? `${log.beforeSummary} → ` : ''}
                      <span className="text-stone-900 font-medium">{log.afterSummary ?? '—'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
