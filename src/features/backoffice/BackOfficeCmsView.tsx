import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, Edit2 } from 'lucide-react';
import { mockDbStore } from '../../services/mockDb';
import { uploadAdminImage } from '../../services/mediaUpload';

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '/api/v1';

async function cmsRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = mockDbStore.loadSession()?.token;
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as T;
}

type CmsSubTab = 'banners' | 'campaigns' | 'sections';

export function BackOfficeCmsView({ onError }: { onError: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<CmsSubTab>('banners');
  const [banners, setBanners] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerImage, setBannerImage] = useState('');
  const [bannerCtaUrl, setBannerCtaUrl] = useState('/');

  const [campName, setCampName] = useState('');
  const [campSlug, setCampSlug] = useState('');
  const [campDiscount, setCampDiscount] = useState('10');

  const [secType, setSecType] = useState('hero');
  const [secTitle, setSecTitle] = useState('');

  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, c, s] = await Promise.all([
        cmsRequest<any[]>('/admin/banners').catch(() => []),
        cmsRequest<any[]>('/admin/campaigns').catch(() => []),
        cmsRequest<any[]>('/admin/cms/sections').catch(() => []),
      ]);
      setBanners(b);
      setCampaigns(c);
      setSections(s);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load CMS data');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleAddBanner(e: FormEvent) {
    e.preventDefault();
    if (!bannerImage.trim()) return;
    try {
      await cmsRequest('/admin/banners', {
        method: 'POST',
        body: JSON.stringify({
          titleEn: bannerTitle.trim() || 'Featured Banner',
          desktopImageUrl: bannerImage.trim(),
          ctaUrl: bannerCtaUrl.trim() || '/',
          isActive: true,
        }),
      });
      setBannerTitle('');
      setBannerImage('');
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create banner');
    }
  }

  async function handleAddCampaign(e: FormEvent) {
    e.preventDefault();
    if (!campName.trim() || !campSlug.trim()) return;
    try {
      await cmsRequest('/admin/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: campName.trim(),
          slug: campSlug.trim().toLowerCase(),
          discountType: 'PERCENT',
          discountValue: Number(campDiscount) || 10,
          status: 'ACTIVE',
        }),
      });
      setCampName('');
      setCampSlug('');
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create campaign');
    }
  }

  async function handleAddSection(e: FormEvent) {
    e.preventDefault();
    try {
      await cmsRequest('/admin/cms/sections', {
        method: 'POST',
        body: JSON.stringify({
          sectionType: secType,
          titleEn: secTitle.trim() || secType,
          status: 'PUBLISHED',
          displayOrder: sections.length,
        }),
      });
      setSecTitle('');
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create section');
    }
  }

  async function handleUpdateBanner(e: FormEvent) {
    e.preventDefault();
    if (!editingBannerId) return;
    setLoading(true);
    try {
      await cmsRequest(`/admin/banners/${editingBannerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          titleEn: bannerTitle.trim() || undefined,
          desktopImageUrl: bannerImage.trim() || undefined,
          ctaUrl: bannerCtaUrl.trim() || undefined,
          isActive: true,
        }),
      });
      setBannerTitle('');
      setBannerImage('');
      setBannerCtaUrl('/');
      setEditingBannerId(null);
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update banner');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateCampaign(e: FormEvent) {
    e.preventDefault();
    if (!editingCampaignId) return;
    setLoading(true);
    try {
      await cmsRequest(`/admin/campaigns/${editingCampaignId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: campName.trim() || undefined,
          slug: campSlug.trim().toLowerCase() || undefined,
          discountType: 'PERCENT',
          discountValue: Number(campDiscount) || 10,
          status: 'ACTIVE',
        }),
      });
      setCampName('');
      setCampSlug('');
      setCampDiscount('10');
      setEditingCampaignId(null);
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update campaign');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateSection(e: FormEvent) {
    e.preventDefault();
    if (!editingSectionId) return;
    setLoading(true);
    try {
      await cmsRequest(`/admin/cms/sections/${editingSectionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          sectionType: secType,
          titleEn: secTitle.trim() || undefined,
          status: 'PUBLISHED',
          displayOrder: sections.length,
        }),
      });
      setSecTitle('');
      setEditingSectionId(null);
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update section');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(endpoint: string) {
    try {
      await cmsRequest(endpoint, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete item');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-stone-900">CMS, Banners & Campaigns</h1>
          <p className="text-xs text-stone-500">
            Manage storefront banners, seasonal events, and homepage sections from the database.
          </p>
        </div>
        <div className="flex gap-2">
          {(['banners', 'campaigns', 'sections'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer capitalize ${
                subTab === t
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="text-xs text-stone-500">Loading CMS records...</p>}

      {subTab === 'banners' && (
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editingBannerId) return handleUpdateBanner(e);
              void handleAddBanner(e);
            }}
            className="grid gap-3 sm:grid-cols-4 items-end"
          >
            <div>
              <label className="block text-xs text-stone-600 mb-1">Title</label>
              <input
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Eid Collection"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-stone-600 mb-1">Hero Background Image (Upload or URL) *</label>
              <div className="flex gap-2">
                <input
                  required={!bannerImage.startsWith('data:')}
                  value={bannerImage.startsWith('data:') ? '' : bannerImage}
                  onChange={(e) => setBannerImage(e.target.value)}
                  placeholder={bannerImage.startsWith('data:') ? 'Legacy embedded image retained' : 'https://... or upload from computer'}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                />
                <label className="shrink-0 px-3 py-2 text-xs font-medium bg-stone-100 border border-stone-300 rounded-lg cursor-pointer hover:bg-stone-200">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try { setBannerImage(await uploadAdminImage(file)); }
                      catch (err) { window.alert(err instanceof Error ? err.message : 'Upload failed'); }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
            {editingBannerId ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBannerTitle('');
                    setBannerImage('');
                    setBannerCtaUrl('/');
                    setEditingBannerId(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50 rounded-lg cursor-pointer border border-stone-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Update Banner
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Banner
              </button>
            )}
          </form>
          <div className="divide-y divide-stone-100">
            {banners.map((b) => {
              const isEditing = editingBannerId === b.id;
              return (
                <div
                  key={b.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-stone-900">
                      {b.title_en || b.titleEn || b.id}
                    </p>
                    <p className="text-stone-500 truncate max-w-md">
                      {b.desktop_image_url || b.desktopImageUrl}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isEditing ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBannerTitle('');
                          setBannerImage('');
                          setBannerCtaUrl('/');
                          setEditingBannerId(null);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setBannerTitle(b.title_en || b.titleEn || '');
                          setBannerImage(b.desktop_image_url || b.desktopImageUrl || '');
                          setBannerCtaUrl(b.cta_url || b.ctaUrl || '/');
                          setEditingBannerId(b.id);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(`/admin/banners/${b.id}`)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {banners.length === 0 && <p className="text-xs text-stone-500 py-3">No banners yet.</p>}
          </div>
        </div>
      )}

      {subTab === 'campaigns' && (
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editingCampaignId) return handleUpdateCampaign(e);
              void handleAddCampaign(e);
            }}
            className="grid gap-3 sm:grid-cols-4 items-end"
          >
            <div>
              <label className="block text-xs text-stone-600 mb-1">Event Name *</label>
              <input
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="Pohela Boishakh"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Slug *</label>
              <input
                required
                value={campSlug}
                onChange={(e) => setCampSlug(e.target.value)}
                placeholder="boishakh-2026"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Discount %</label>
              <input
                type="number"
                value={campDiscount}
                onChange={(e) => setCampDiscount(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
            {editingCampaignId ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCampName('');
                    setCampSlug('');
                    setCampDiscount('10');
                    setEditingCampaignId(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50 rounded-lg cursor-pointer border border-stone-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Update Event
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Event
              </button>
            )}
          </form>
          <div className="divide-y divide-stone-100">
            {campaigns.map((c) => {
              const isEditing = editingCampaignId === c.id;
              return (
                <div
                  key={c.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-stone-900">{c.name}</p>
                    <p className="text-stone-500">{c.slug} · {c.status}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isEditing ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCampName('');
                          setCampSlug('');
                          setCampDiscount('10');
                          setEditingCampaignId(null);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCampName(c.name || '');
                          setCampSlug(c.slug || '');
                          setCampDiscount(
                            String(c.discount_value ?? c.discountValue ?? '10'),
                          );
                          setEditingCampaignId(c.id);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(`/admin/campaigns/${c.id}`)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {campaigns.length === 0 && <p className="text-xs text-stone-500 py-3">No campaigns yet.</p>}
          </div>
        </div>
      )}

      {subTab === 'sections' && (
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editingSectionId) return handleUpdateSection(e);
              void handleAddSection(e);
            }}
            className="grid gap-3 sm:grid-cols-3 items-end"
          >
            <div>
              <label className="block text-xs text-stone-600 mb-1">Section Type</label>
              <select
                value={secType}
                onChange={(e) => setSecType(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              >
                <option value="hero">Hero</option>
                <option value="category_grid">Category Grid</option>
                <option value="featured_products">Featured Products</option>
                <option value="new_arrivals">New Arrivals</option>
                <option value="lookbook">Lookbook</option>
                <option value="promotion_banner">Promotion Banner</option>
                <option value="event_banner">Event Banner</option>
                <option value="trust_strip">Trust Strip</option>
                <option value="newsletter">Newsletter</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Title</label>
              <input
                value={secTitle}
                onChange={(e) => setSecTitle(e.target.value)}
                placeholder="Section title"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
            {editingSectionId ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSecTitle('');
                    setEditingSectionId(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50 rounded-lg cursor-pointer border border-stone-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Update Section
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Section
              </button>
            )}
          </form>
          <div className="divide-y divide-stone-100">
            {sections.map((s) => {
              const isEditing = editingSectionId === s.id;
              return (
                <div
                  key={s.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-stone-900">
                      {s.title_en || s.section_type}
                    </p>
                    <p className="text-stone-500">
                      {s.section_type} · {s.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isEditing ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSecTitle('');
                          setEditingSectionId(null);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSecType(s.section_type || 'hero');
                          setSecTitle(s.title_en || s.title || '');
                          setEditingSectionId(s.id);
                        }}
                        className="p-1.5 text-stone-600 hover:bg-stone-50 rounded cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleDelete(`/admin/cms/sections/${s.id}`)
                      }
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {sections.length === 0 && <p className="text-xs text-stone-500 py-3">No homepage sections yet.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
