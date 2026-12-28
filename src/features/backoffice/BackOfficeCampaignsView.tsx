/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { uploadAdminImage } from '../../services/mediaUpload';
import {
  ArrowRight,
  Edit2,
  Eye,
  EyeOff,
  Image,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { Campaign, CampaignCreateInput } from '../../shared/types/domain';

const DATE_INPUT_MAX = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 16);

interface CampaignRow extends Campaign {
  previewUrl?: string;
}

export function BackOfficeCampaignsView({
  onError,
}: {
  onError: (msg: string) => void;
}) {
  const { locale, formatPrice, formatCount } = useI18n();
  const { session, handleApiError } = useAuth();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [draft, setDraft] = useState<CampaignCreateInput>({
    nameEn: '',
    nameBn: '',
    descriptionEn: '',
    descriptionBn: '',
    imageUrl: '',
    ctaText: 'Shop Now',
    ctaUrl: '/',
    startDate: '',
    endDate: '',
    displayPriority: 0,
    displayFrequency: 'once_per_day',
    autoplayEnabled: true,
    autoplayInterval: 5000,
    status: 'draft',
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);

  const loadCampaigns = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const rows = await repositories.settings.listCampaignsAdmin();
      setCampaigns(rows);
    } catch (err) {
      const msg = handleApiError(err);
      setErrorMsg(msg);
      onError(msg);
    } finally {
      setLoading(false);
    }
  }, [session, handleApiError, onError]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const statusLabel = (status: Campaign['status']) => {
    if (locale === 'bn') {
      return {
        draft: 'খসড়া',
        published: 'প্রকাশিত',
        inactive: 'নিষ্ক্রিয়',
      }[status];
    }
    return {
      draft: 'Draft',
      published: 'Published',
      inactive: 'Inactive',
    }[status];
  };

  const statusBadgeClass = (status: Campaign['status']) => {
    const base = 'text-[10px] font-medium px-2 py-0.5 rounded';
    switch (status) {
      case 'published':
        return `${base} bg-teal-50 text-teal-700 border border-teal-100`;
      case 'inactive':
        return `${base} bg-stone-50 text-stone-500 border border-stone-200`;
      default:
        return `${base} bg-amber-50 text-amber-700 border border-amber-100`;
    }
  };

  const frequencyLabel = (f: Campaign['displayFrequency']) => {
    if (locale === 'bn') {
      return {
        every_visit: 'প্রতি ভিজিট',
        once_per_session: 'একবার সেশন',
        once_per_day: 'একবার দিনে',
      }[f];
    }
    return {
      every_visit: 'Every visit',
      once_per_session: 'Once per session',
      once_per_day: 'Once per day',
    }[f];
  };

  const handleSetDraft = (input: Partial<CampaignCreateInput>) => {
    setDraft((prev) => ({ ...prev, ...input }));
    setStatusError(null);
  };

  const handleCreateCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (!draft.nameEn.trim() || !draft.imageUrl.trim()) {
      setStatusError('Campaign name and banner image are required.');
      return;
    }
    if (!draft.startDate || !draft.endDate) {
      setStatusError('Start and end dates are required.');
      return;
    }
    if (new Date(draft.endDate) <= new Date(draft.startDate)) {
      setStatusError('End date must be after start date.');
      return;
    }
    setSaving(true);
    setStatusError(null);
    try {
      const created = await repositories.settings.createCampaign(session, {
        ...draft,
        nameEn: draft.nameEn.trim(),
        nameBn: draft.nameBn?.trim() || draft.nameEn.trim(),
        imageUrl: draft.imageUrl.trim(),
        ctaText: draft.ctaText?.trim() || 'Shop Now',
        ctaUrl: draft.ctaUrl?.trim() || '/',
      });
      setCampaigns((prev) => [created, ...prev]);
      setDraft({
        nameEn: '',
        nameBn: '',
        descriptionEn: '',
        descriptionBn: '',
        imageUrl: '',
        ctaText: 'Shop Now',
        ctaUrl: '/',
        startDate: '',
        endDate: '',
        displayPriority: 0,
        displayFrequency: 'once_per_day',
        autoplayEnabled: true,
        autoplayInterval: 5000,
        status: 'draft',
      });
      setCreating(false);
    } catch (err) {
      setStatusError(handleApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateCampaign = async () => {
    if (!session || !editingId) return;
    const campaign = campaigns.find((c) => c.id === editingId);
    if (!campaign) return;
    setSaving(true);
    setStatusError(null);
    try {
      const updated = await repositories.settings.updateCampaign(
        session,
        campaign.id,
        {
          nameEn: draft.nameEn.trim() || campaign.nameEn,
          nameBn: draft.nameBn?.trim() || campaign.nameBn,
          descriptionEn: draft.descriptionEn,
          descriptionBn: draft.descriptionBn,
          imageUrl: draft.imageUrl.trim() || campaign.imageUrl,
          ctaText: draft.ctaText?.trim() || campaign.ctaText,
          ctaUrl: draft.ctaUrl?.trim() || campaign.ctaUrl,
          startDate: draft.startDate || campaign.startDate,
          endDate: draft.endDate || campaign.endDate,
          displayPriority: draft.displayPriority,
          displayFrequency: draft.displayFrequency,
          autoplayEnabled: draft.autoplayEnabled,
          autoplayInterval: draft.autoplayInterval,
        },
      );
      setCampaigns((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
      setEditingId(null);
    } catch (err) {
      setStatusError(handleApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSetStatus = async (campaign: Campaign, status: Campaign['status']) => {
    if (!session) return;
    setSaving(true);
    setStatusError(null);
    try {
      const updated = await repositories.settings.setCampaignStatus(
        session,
        campaign.id,
        status,
      );
      setCampaigns((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
    } catch (err) {
      setStatusError(handleApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCampaign = async (campaign: Campaign) => {
    if (!session) return;
    if (
      !window.confirm(
        locale === 'bn'
          ? `অভিযান "${campaign.nameEn}" মুছে ফেলা যাবে। চালিয়ে যেতে চান?`
          : `Delete campaign "${campaign.nameEn}"?`,
      )
    )
      return;
    setSaving(true);
    setStatusError(null);
    try {
      await repositories.settings.deleteCampaign(session, campaign.id);
      setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
      if (editingId === campaign.id) setEditingId(null);
    } catch (err) {
      setStatusError(handleApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => campaigns, [campaigns]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-stone-900">
            {locale === 'bn' ? 'প্রচার অভিযান' : 'Promotional Campaigns'}
          </h1>
          <p className="text-xs text-stone-500">
            {locale === 'bn'
              ? 'স্টোরফ্রন্টে প্রদর্শিত প্রচার পপ-আপ এবং ব্যানো ক্যাম페াইন পরিচালনা করুন।'
              : 'Manage promotional popups and banners shown on the storefront.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadCampaigns()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {locale === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
          </button>
        </div>
      </div>

      {loading && (
        <p className="text-xs text-stone-500 animate-pulse">
          Loading campaigns...
        </p>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {statusError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 mb-4">
          {statusError}
        </div>
      )}

      {/* Create / Edit form */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            {editingId ? (locale === 'bn' ? 'অভিয়ान সম্পাদনা' : 'Edit Campaign') : locale === 'bn' ? 'নতুন অভিযান' : 'New Campaign'}
          </h2>
        </div>

        <form
          onSubmit={editingId ? (e) => { e.preventDefault(); void handleUpdateCampaign(); } : handleCreateCampaign}
          className="grid gap-3 sm:grid-cols-4 items-end"
        >
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'ক্যাম페ানের নাম (ইংরেজি)' : 'Campaign Name (EN)'} *
            </label>
            <input
              required
              value={draft.nameEn}
              onChange={(e) => handleSetDraft({ nameEn: e.target.value })}
              placeholder="Eid Collection Launch"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'ক্যাম페ানের নাম (বাংলা)' : 'Campaign Name (BN)'}
            </label>
            <input
              value={draft.nameBn}
              onChange={(e) => handleSetDraft({ nameBn: e.target.value })}
              placeholder="ঈদ সংগ্রহ lanzamiento"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'বর্ণনা (ইংরেজি)' : 'Description (EN)'}
            </label>
            <input
              value={draft.descriptionEn}
              onChange={(e) => handleSetDraft({ descriptionEn: e.target.value })}
              placeholder="Short description"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'বর্ণনা (বাংলা)' : 'Description (BN)'}
            </label>
            <input
              value={draft.descriptionBn}
              onChange={(e) => handleSetDraft({ descriptionBn: e.target.value })}
              placeholder="সংক্ষিপ্ত বিবরণ"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              {locale === 'bn' ? 'ব্যানার ছবি URL' : 'Banner Image URL'} *
            </label>
            <div className="flex gap-2">
              <input
                required={!draft.imageUrl.startsWith('data:')}
                value={draft.imageUrl.startsWith('data:') ? '' : draft.imageUrl}
                onChange={(e) => handleSetDraft({ imageUrl: e.target.value })}
                placeholder={draft.imageUrl.startsWith('data:') ? 'Legacy embedded image retained' : 'https://... or upload an image'}
                className="flex-1 px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
              <label className="shrink-0 px-3 py-2 text-xs font-medium bg-stone-100 border border-stone-300 rounded-lg cursor-pointer hover:bg-stone-200">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  ref={imageInputRef}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try { handleSetDraft({ imageUrl: await uploadAdminImage(file) }); }
                    catch (err) { window.alert(err instanceof Error ? err.message : 'Upload failed'); }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              CTA Text
            </label>
            <input
              value={draft.ctaText}
              onChange={(e) => handleSetDraft({ ctaText: e.target.value })}
              placeholder="Shop Now"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              CTA URL
            </label>
            <input
              value={draft.ctaUrl}
              onChange={(e) => handleSetDraft({ ctaUrl: e.target.value })}
              placeholder="/shop"
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              Start Date
            </label>
            <input
              type="datetime-local"
              required
              max={DATE_INPUT_MAX}
              value={draft.startDate}
              onChange={(e) => handleSetDraft({ startDate: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              End Date
            </label>
            <input
              type="datetime-local"
              required
              max={DATE_INPUT_MAX}
              value={draft.endDate}
              onChange={(e) => handleSetDraft({ endDate: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              Priority
            </label>
            <input
              type="number"
              min="0"
              value={String(draft.displayPriority ?? 0)}
              onChange={(e) =>
                handleSetDraft({ displayPriority: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg tabular-nums"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              Frequency
            </label>
            <select
              value={draft.displayFrequency}
              onChange={(e) =>
                handleSetDraft({ displayFrequency: e.target.value as any })
              }
              className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg"
            >
              <option value="every_visit">Every visit</option>
              <option value="once_per_session">Once per session</option>
              <option value="once_per_day">Once per day</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              Status
            </label>
            <select
              value={draft.status}
              onChange={(e) =>
                handleSetDraft({ status: e.target.value as Campaign['status'] })
              }
              className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1 flex items-end">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Autoplay
            </label>
            <button
              type="button"
              onClick={() =>
                handleSetDraft({ autoplayEnabled: !draft.autoplayEnabled })
              }
              className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border ${
                draft.autoplayEnabled
                  ? 'bg-white text-stone-900 border-stone-300'
                  : 'bg-stone-100 text-stone-500 border-stone-200'
              } cursor-pointer`}
            >
              {draft.autoplayEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">
              Autoplay Interval (ms)
            </label>
            <input
              type="number"
              min="1000"
              value={String(draft.autoplayInterval ?? 5000)}
              onChange={(e) =>
                handleSetDraft({ autoplayInterval: Number(e.target.value) || 5000 })
              }
              disabled={!draft.autoplayEnabled}
              className={`w-full px-3 py-2 text-xs border border-stone-300 rounded-lg tabular-nums ${
                !draft.autoplayEnabled ? 'bg-stone-50 text-stone-400' : ''
              }`}
            />
          </div>
          <div className="sm:col-span-2 flex gap-2 items-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditingId(null);
                setDraft({
                  nameEn: '',
                  nameBn: '',
                  descriptionEn: '',
                  descriptionBn: '',
                  imageUrl: '',
                  ctaText: 'Shop Now',
                  ctaUrl: '/',
                  startDate: '',
                  endDate: '',
                  displayPriority: 0,
                  displayFrequency: 'once_per_day',
                  autoplayEnabled: true,
                  autoplayInterval: 5000,
                  status: 'draft',
                });
                setStatusError(null);
              }}
              className="px-3 py-2 text-xs font-medium text-stone-600 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {editingId ? 'Update' : 'Create Campaign'}
            </button>
          </div>
          {statusError && (
            <div className="sm:col-span-12 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800">
              {statusError}
            </div>
          )}
        </form>
      </div>

      {/* Campaign list */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-900">
            {locale === 'bn' ? 'অভিযান তালিকা' : 'Campaigns'} ({formatCount(filtered.length)})
          </h2>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-stone-500 text-center py-8">
            {locale === 'bn' ? 'কোনো প্রচার অভিযান নেই।' : 'No campaigns yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-y border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Image</th>
                  <th className="py-2.5 px-3 font-medium">Name</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Schedule</th>
                  <th className="py-2.5 px-3 font-medium">Priority</th>
                  <th className="py-2.5 px-3 font-medium">Frequency</th>
                  <th className="py-2.5 px-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <img
                          src={c.imageUrl}
                          alt={c.nameEn}
                          className="w-10 h-10 object-cover rounded border border-stone-200 bg-stone-50"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22><rect width=%2240%22 height=%2240%22 fill=%22%23e5e7eb%22/><text x=%2250%22 y=%2250%22 font-size=%2210%22 text-anchor=%22middle%22 dy=%22.3em%22 fill=%22%239ca3af%22>img</text></svg>';
                          }}
                        />
                        <span className="text-[10px] text-stone-500 truncate max-w-[120px]">
                          {c.imageUrl}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-stone-900">
                        {locale === 'bn' && c.nameBn ? c.nameBn : c.nameEn}
                      </p>
                      {c.descriptionEn && (
                        <p className="text-[10px] text-stone-500 truncate max-w-xs">
                          {c.descriptionEn}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={statusBadgeClass(c.status)}>
                        {statusLabel(c.status)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-stone-700">
                      <p className="font-medium">
                        {new Date(c.startDate).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        →{' '}
                        {new Date(c.endDate).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-stone-700 font-mono">
                      {c.displayPriority}
                    </td>
                    <td className="py-2.5 px-3 text-stone-600">
                      {frequencyLabel(c.displayFrequency)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {editingId === c.id ? (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleSetDraft({
                                  nameEn: c.nameEn,
                                  nameBn: c.nameBn ?? c.nameEn,
                                  descriptionEn: c.descriptionEn ?? '',
                                  descriptionBn: c.descriptionBn ?? '',
                                  imageUrl: c.imageUrl,
                                  ctaText: c.ctaText,
                                  ctaUrl: c.ctaUrl,
                                  startDate: c.startDate.slice(0, 16),
                                  endDate: c.endDate.slice(0, 16),
                                  displayPriority: c.displayPriority,
                                  displayFrequency: c.displayFrequency,
                                  autoplayEnabled: c.autoplayEnabled,
                                  autoplayInterval: c.autoplayInterval,
                                })
                              }
                              className="p-1.5 text-stone-600 bg-white border border-stone-300 hover:bg-stone-50 rounded cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setEditingId(null)}
                              className="p-1.5 text-stone-600 bg-white border border-stone-300 hover:bg-stone-50 rounded cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setEditingId(c.id);
                                setDraft({
                                  nameEn: c.nameEn,
                                  nameBn: c.nameBn ?? c.nameEn,
                                  descriptionEn: c.descriptionEn ?? '',
                                  descriptionBn: c.descriptionBn ?? '',
                                  imageUrl: c.imageUrl,
                                  ctaText: c.ctaText,
                                  ctaUrl: c.ctaUrl,
                                  startDate: c.startDate.slice(0, 16),
                                  endDate: c.endDate.slice(0, 16),
                                  displayPriority: c.displayPriority,
                                  displayFrequency: c.displayFrequency,
                                  autoplayEnabled: c.autoplayEnabled,
                                  autoplayInterval: c.autoplayInterval,
                                  status: c.status,
                                });
                                setStatusError(null);
                              }}
                              className="p-1.5 text-stone-600 bg-white border border-stone-300 hover:bg-stone-50 rounded cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleSetStatus(
                                  c,
                                  c.status === 'published' ? 'inactive' : 'published',
                                )
                              }
                              className="p-1.5 rounded cursor-pointer"
                              title={
                                c.status === 'published'
                                  ? 'Deactivate'
                                  : 'Activate'
                              }
                            >
                              {c.status === 'published' ? (
                                <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                              ) : (
                                <Eye className="w-3.5 h-3.5 text-teal-600" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDeleteCampaign(c)}
                              aria-label={`Delete ${c.nameEn}`}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
