/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type FormEvent } from 'react';
import { MapPin, Plus, Power, Save, X } from 'lucide-react';
import { useAuth, useCan } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { PlatformSettings } from '../../services/repositories/interfaces';
import { OutletCreateSchema, PlatformSettingsPatchSchema, StaffUserSchema } from '../../shared/schemas/domain';
import { Role, type DeliveryZone, type Outlet, type User } from '../../shared/types/domain';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { toPoisha } from '../../shared/utils/money';
import { formatOutletNames } from './backofficePagination';

interface BackOfficeSettingsViewProps {
  outlets: Outlet[];
  deliveryZones: DeliveryZone[];
  staffUsers: User[];
  platformSettings: PlatformSettings;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export function BackOfficeSettingsView({
  outlets,
  deliveryZones,
  staffUsers,
  platformSettings,
  onRefresh,
  onError,
}: BackOfficeSettingsViewProps) {
  const { session, handleApiError } = useAuth();
  const { locale, dict, formatPrice, formatCount } = useI18n();

  const canOutlets = useCan('settings:outlets:manage');
  const canUsers = useCan('settings:users:manage');
  const canPayments = useCan('settings:payments:manage');

  const [vatStr, setVatStr] = useState(String(platformSettings.vatRatePercent));
  const [codThresholdStr, setCodThresholdStr] = useState(
    String(platformSettings.codFailBlockThreshold),
  );
  const [ttlStr, setTtlStr] = useState(String(platformSettings.reservationTtlMinutes));
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [outletModalOpen, setOutletModalOpen] = useState(false);
  const [outCode, setOutCode] = useState('');
  const [outPrefix, setOutPrefix] = useState('');
  const [outNameEn, setOutNameEn] = useState('');
  const [outNameBn, setOutNameBn] = useState('');
  const [outDivision, setOutDivision] = useState('Dhaka');
  const [outDistrict, setOutDistrict] = useState('Dhaka');
  const [outAddress, setOutAddress] = useState('');
  const [outPhone, setOutPhone] = useState('01711000109');
  const [outHours, setOutHours] = useState('10:30 AM – 9:30 PM');
  const [modalErr, setModalErr] = useState<string | null>(null);

  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('01711000222');
  const [staffRole, setStaffRole] = useState<Role>(Role.Sales);
  const [staffOutletIds, setStaffOutletIds] = useState<string[]>([outlets[0]?.id ?? 'out-dhn']);
  const [editingStaffOutlets, setEditingStaffOutlets] = useState<User | null>(null);
  const [assignedOutletsDraft, setAssignedOutletsDraft] = useState<string[]>([]);

  useEffect(() => {
    setVatStr(String(platformSettings.vatRatePercent));
    setCodThresholdStr(String(platformSettings.codFailBlockThreshold));
    setTtlStr(String(platformSettings.reservationTtlMinutes));
  }, [platformSettings.vatRatePercent, platformSettings.codFailBlockThreshold, platformSettings.reservationTtlMinutes]);

  useEscapeKey(outletModalOpen || staffModalOpen || Boolean(editingStaffOutlets), () => {
    setOutletModalOpen(false);
    setStaffModalOpen(false);
    setEditingStaffOutlets(null);
  });

  if (!session) return null;

  async function handleSaveGlobal(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setSettingsSavedMsg(null);
    const parsed = PlatformSettingsPatchSchema.safeParse({
      vatRatePercent: Number(vatStr),
      codFailBlockThreshold: Number(codThresholdStr),
      reservationTtlMinutes: Number(ttlStr),
    });
    if (!parsed.success) {
      onError(parsed.error.issues[0]?.message ?? 'Invalid settings values');
      return;
    }

    setBusyKey('global');
    try {
      await repositories.settings.updatePlatformSettings(session, parsed.data);
      setSettingsSavedMsg('Global tax and COD rules saved.');
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleZoneFeeDelta(zone: DeliveryZone, deltaBdt: number) {
    if (!session) return;
    setBusyKey(zone.id);
    try {
      const nextFeePoisha = Math.max(0, zone.feePoisha + toPoisha(deltaBdt));
      await repositories.settings.updateDeliveryZone(session, zone.id, {
        feePoisha: nextFeePoisha,
        freeAbovePoisha: zone.freeAbovePoisha,
      });
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleOutlet(outlet: Outlet) {
    if (!session) return;
    setBusyKey(outlet.id);
    try {
      await repositories.settings.toggleOutletActive(session, outlet.id, !outlet.isActive);
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateOutlet(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setModalErr(null);
    const parsed = OutletCreateSchema.safeParse({
      code: outCode,
      invoicePrefix: outPrefix,
      nameEn: outNameEn,
      nameBn: outNameBn || outNameEn,
      division: outDivision,
      district: outDistrict,
      address: outAddress,
      phone: outPhone,
      hours: outHours,
    });
    if (!parsed.success) {
      setModalErr(parsed.error.issues[0]?.message ?? 'Check outlet fields');
      return;
    }

    setBusyKey('new-outlet');
    try {
      await repositories.settings.createOutlet(session, parsed.data);
      setOutletModalOpen(false);
      setOutCode('');
      setOutPrefix('');
      setOutNameEn('');
      setOutNameBn('');
      setOutAddress('');
      await onRefresh();
    } catch (err) {
      setModalErr(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setModalErr(null);
    const parsed = StaffUserSchema.safeParse({
      name: staffName,
      email: staffEmail,
      phone: staffPhone,
      role: staffRole,
      outletIds: staffOutletIds,
    });
    if (!parsed.success) {
      setModalErr(parsed.error.issues[0]?.message ?? 'Invalid staff user details');
      return;
    }

    setBusyKey('new-staff');
    try {
      await repositories.settings.createStaff(session, parsed.data);
      setStaffModalOpen(false);
      setStaffName('');
      setStaffEmail('');
      await onRefresh();
    } catch (err) {
      setModalErr(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdateStaffRole(user: User, nextRole: Role) {
    if (!session) return;
    setBusyKey(user.id);
    try {
      const nextOutlets =
        nextRole === Role.Admin
          ? outlets.map((o) => o.id)
          : user.outletIds.length > 0
            ? user.outletIds
            : [outlets[0]?.id ?? 'out-dhn'];
      await repositories.settings.updateStaff(session, user.id, {
        role: nextRole,
        outletIds: nextOutlets,
      });
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleStaffActive(user: User) {
    if (!session) return;
    setBusyKey(user.id);
    try {
      await repositories.settings.updateStaff(session, user.id, {
        isActive: !user.isActive,
      });
      await onRefresh();
    } catch (err) {
      onError(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveStaffOutlets(e: FormEvent) {
    e.preventDefault();
    if (!session || !editingStaffOutlets) return;
    if (assignedOutletsDraft.length === 0) {
      setModalErr('Assign at least one outlet.');
      return;
    }
    setModalErr(null);
    setBusyKey(editingStaffOutlets.id);
    try {
      await repositories.settings.updateStaff(session, editingStaffOutlets.id, {
        outletIds: assignedOutletsDraft,
      });
      setEditingStaffOutlets(null);
      await onRefresh();
    } catch (err) {
      setModalErr(handleApiError(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">
          {dict.backoffice.settingsView.title}
        </h1>
        <p className="text-xs text-stone-500 mt-0.5">
          All outlet, tax, delivery zone, and staff changes are recorded in the immutable audit log.
        </p>
      </div>

      {canPayments && (
        <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900">
            {dict.backoffice.settingsView.globalTitle}
          </h2>
          {settingsSavedMsg && (
            <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg p-2.5">
              {settingsSavedMsg}
            </p>
          )}
          <form onSubmit={handleSaveGlobal} className="grid gap-4 sm:grid-cols-4 items-end">
            <div>
              <label htmlFor="set-vat" className="block text-xs font-medium text-stone-700 mb-1">
                VAT Rate (%)
              </label>
              <input
                id="set-vat"
                type="number"
                step="0.5"
                value={vatStr}
                onChange={(e) => setVatStr(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="set-cod" className="block text-xs font-medium text-stone-700 mb-1">
                COD Fail Block Threshold
              </label>
              <input
                id="set-cod"
                type="number"
                value={codThresholdStr}
                onChange={(e) => setCodThresholdStr(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="set-ttl" className="block text-xs font-medium text-stone-700 mb-1">
                Reservation Hold (min)
              </label>
              <input
                id="set-ttl"
                type="number"
                value={ttlStr}
                onChange={(e) => setTtlStr(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={busyKey === 'global'}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {dict.backoffice.settingsView.saveSettings}
              </button>
            </div>
          </form>

          <div className="pt-3 border-t border-stone-200 space-y-2.5">
            <h3 className="text-xs font-semibold text-stone-900">
              {dict.backoffice.settingsView.zonesTitle}
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {deliveryZones.map((zone) => (
                <div
                  key={zone.id}
                  className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2 text-xs tabular-nums"
                >
                  <p className="font-semibold text-stone-900">{zone.nameEn}</p>
                  <p className="text-stone-600">
                    Fee: <span className="font-semibold text-stone-900">{formatPrice(zone.feePoisha)}</span>
                    {zone.freeAbovePoisha !== null && ` · Free ≥ ${formatPrice(zone.freeAbovePoisha)}`}
                  </p>
                  {zone.code !== 'OUTLET_PICKUP' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyKey === zone.id}
                        onClick={() => void handleZoneFeeDelta(zone, -10)}
                        className="px-2 py-1 bg-white border border-stone-300 rounded text-[11px] hover:border-stone-400 cursor-pointer"
                      >
                        -৳10
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === zone.id}
                        onClick={() => void handleZoneFeeDelta(zone, 10)}
                        className="px-2 py-1 bg-white border border-stone-300 rounded text-[11px] hover:border-stone-400 cursor-pointer"
                      >
                        +৳10
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {canOutlets && (
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.settingsView.outletsTitle}
            </h2>
            <button
              type="button"
              onClick={() => {
                setModalErr(null);
                setOutletModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {dict.backoffice.settingsView.addOutlet}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Code · Prefix</th>
                  <th className="py-2.5 px-4 font-medium">Branch Name</th>
                  <th className="py-2.5 px-4 font-medium">Location · Phone</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {outlets.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 px-4 font-mono text-stone-900">
                      {o.code} · {o.invoicePrefix}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-stone-900">{o.nameEn}</p>
                      <p className="text-[11px] text-stone-500">{o.hours}</p>
                    </td>
                    <td className="py-2.5 px-4 text-stone-600">
                      {o.district} · {o.phone}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={o.isActive ? 'text-teal-700 font-medium' : 'text-stone-400'}>
                        {o.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyKey === o.id}
                        onClick={() => void handleToggleOutlet(o)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer"
                      >
                        <Power className="w-3 h-3" />
                        {o.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canUsers && (
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-stone-900">
              {dict.backoffice.settingsView.staffTitle} ({formatCount(staffUsers.length)})
            </h2>
            <button
              type="button"
              onClick={() => {
                setModalErr(null);
                setStaffModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {dict.backoffice.settingsView.addStaff}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Staff Member</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium">Assigned Outlets</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {staffUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-stone-900">{u.name}</p>
                      <p className="font-mono text-[11px] text-stone-500">{u.email}</p>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        aria-label={`Role for ${u.name}`}
                        disabled={busyKey === u.id || u.id === session.user.id}
                        value={u.role}
                        onChange={(e) => void handleUpdateStaffRole(u, e.target.value as Role)}
                        className="px-2 py-1 text-xs bg-white border border-stone-300 rounded-md capitalize disabled:bg-stone-100"
                      >
                        {[Role.Sales, Role.Manager, Role.Admin].map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-stone-700">
                      {u.role === Role.Admin
                        ? dict.backoffice.allOutlets
                        : formatOutletNames(u.outletIds, outlets, locale)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={u.isActive ? 'text-teal-700 font-medium' : 'text-rose-700'}>
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {u.role !== Role.Admin && (
                          <button
                            type="button"
                            disabled={busyKey === u.id}
                            onClick={() => {
                              setModalErr(null);
                              setEditingStaffOutlets(u);
                              setAssignedOutletsDraft(u.outletIds);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer disabled:opacity-40 whitespace-nowrap"
                          >
                            <MapPin className="w-3 h-3" />
                            Outlets
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === u.id || u.id === session.user.id}
                          onClick={() => void handleToggleStaffActive(u)}
                          className="px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {u.isActive ? 'Suspend' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {editingStaffOutlets && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-staff-outlets-title"
          onClick={() => setEditingStaffOutlets(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-sm w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <h2 id="edit-staff-outlets-title" className="text-base font-semibold text-stone-900">
                  Assign Outlets
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">{editingStaffOutlets.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaffOutlets(null)}
                aria-label="Close outlet assignment"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStaffOutlets} className="space-y-4">
              {modalErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {modalErr}
                </p>
              )}

              <div className="space-y-2">
                {outlets.map((outlet) => {
                  const checked = assignedOutletsDraft.includes(outlet.id);
                  return (
                    <label
                      key={outlet.id}
                      className="flex items-center gap-2.5 text-sm text-stone-800 cursor-pointer rounded-lg border border-stone-200 px-3 py-2 hover:bg-stone-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAssignedOutletsDraft((prev) =>
                            checked
                              ? prev.filter((id) => id !== outlet.id)
                              : [...prev, outlet.id],
                          )
                        }
                        className="accent-teal-700"
                      />
                      <span>{locale === 'bn' ? outlet.nameBn : outlet.nameEn}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStaffOutlets(null)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === editingStaffOutlets.id}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Save Outlets
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {outletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-outlet-title"
          onClick={() => setOutletModalOpen(false)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <h2 id="add-outlet-title" className="text-base font-semibold text-stone-900">
                {dict.backoffice.settingsView.addOutlet}
              </h2>
              <button
                type="button"
                onClick={() => setOutletModalOpen(false)}
                aria-label="Close add outlet"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateOutlet} className="space-y-3">
              {modalErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {modalErr}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="out-code" className="block text-xs font-medium text-stone-700 mb-1">
                    Branch Code
                  </label>
                  <input
                    id="out-code"
                    type="text"
                    required
                    value={outCode}
                    onChange={(e) => setOutCode(e.target.value)}
                    placeholder="DHK-BAN"
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="out-prefix" className="block text-xs font-medium text-stone-700 mb-1">
                    Invoice Prefix
                  </label>
                  <input
                    id="out-prefix"
                    type="text"
                    required
                    value={outPrefix}
                    onChange={(e) => setOutPrefix(e.target.value)}
                    placeholder="OUT04"
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="out-name-en" className="block text-xs font-medium text-stone-700 mb-1">
                  Branch Name (EN)
                </label>
                <input
                  id="out-name-en"
                  type="text"
                  required
                  value={outNameEn}
                  onChange={(e) => setOutNameEn(e.target.value)}
                  placeholder="Dhaka – Banani Road 11"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="out-name-bn" className="block text-xs font-medium text-stone-700 mb-1">
                  Branch Name (BN)
                </label>
                <input
                  id="out-name-bn"
                  type="text"
                  value={outNameBn}
                  onChange={(e) => setOutNameBn(e.target.value)}
                  placeholder="ঢাকা – বনানী রোড ১১"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="out-div" className="block text-xs font-medium text-stone-700 mb-1">
                    Division
                  </label>
                  <input
                    id="out-div"
                    type="text"
                    value={outDivision}
                    onChange={(e) => setOutDivision(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="out-dist" className="block text-xs font-medium text-stone-700 mb-1">
                    District
                  </label>
                  <input
                    id="out-dist"
                    type="text"
                    value={outDistrict}
                    onChange={(e) => setOutDistrict(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="out-addr" className="block text-xs font-medium text-stone-700 mb-1">
                  Street Address
                </label>
                <input
                  id="out-addr"
                  type="text"
                  required
                  value={outAddress}
                  onChange={(e) => setOutAddress(e.target.value)}
                  placeholder="House 74, Road 11, Banani, Dhaka"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="out-phone" className="block text-xs font-medium text-stone-700 mb-1">
                    Phone
                  </label>
                  <input
                    id="out-phone"
                    type="text"
                    value={outPhone}
                    onChange={(e) => setOutPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="out-hours" className="block text-xs font-medium text-stone-700 mb-1">
                    Hours
                  </label>
                  <input
                    id="out-hours"
                    type="text"
                    value={outHours}
                    onChange={(e) => setOutHours(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOutletModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'new-outlet'}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {dict.backoffice.settingsView.addOutlet}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {staffModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-staff-title"
          onClick={() => setStaffModalOpen(false)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
              <h2 id="add-staff-title" className="text-base font-semibold text-stone-900">
                {dict.backoffice.settingsView.addStaff}
              </h2>
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                aria-label="Close add staff"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3">
              {modalErr && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {modalErr}
                </p>
              )}
              <div>
                <label htmlFor="st-name" className="block text-xs font-medium text-stone-700 mb-1">
                  Full Name
                </label>
                <input
                  id="st-name"
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="st-email" className="block text-xs font-medium text-stone-700 mb-1">
                    Email
                  </label>
                  <input
                    id="st-email"
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="staff@alpona.bd"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="st-phone" className="block text-xs font-medium text-stone-700 mb-1">
                    Phone (BD)
                  </label>
                  <input
                    id="st-phone"
                    type="text"
                    required
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="st-role" className="block text-xs font-medium text-stone-700 mb-1">
                  Role
                </label>
                <select
                  id="st-role"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as Role)}
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg capitalize"
                >
                  {[Role.Sales, Role.Manager, Role.Admin].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-xs font-medium text-stone-700 mb-1.5">
                  Assigned Outlets
                </span>
                <div className="space-y-1.5">
                  {outlets.map((o) => {
                    const checked = staffOutletIds.includes(o.id);
                    return (
                      <label key={o.id} className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setStaffOutletIds((prev) =>
                              e.target.checked ? [...prev, o.id] : prev.filter((id) => id !== o.id),
                            )
                          }
                        />
                        <span>{o.nameEn}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'new-staff'}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {dict.backoffice.settingsView.addStaff}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
