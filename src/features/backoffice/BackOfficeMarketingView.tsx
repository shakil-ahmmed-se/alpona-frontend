/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail, MessageSquare, Plus, Tag, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { mockDbStore } from '../../services/mockDb';
import type { Coupon, NewsletterSubscriber, Product, Review } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';

interface BackOfficeMarketingViewProps {
  products: Product[];
}

export function BackOfficeMarketingView({ products }: BackOfficeMarketingViewProps) {
  const { locale, formatPrice, formatCount } = useI18n();
  const { session, handleApiError } = useAuth();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [newsletterError, setNewsletterError] = useState<string | null>(null);
  const [newsletterBusyId, setNewsletterBusyId] = useState<string | null>(null);

  interface FlashSale { id: string; titleEn: string; titleBn: string; discountPercent: number; startsAt: string; endsAt: string; isActive: boolean; }
  const API_BASE =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
    'http://localhost:4000/api/v1';
  const [flashSales, setFlashSales] = useState<FlashSale[]>([]);
  const [fsTitle, setFsTitle] = useState('');
  const [fsDiscount, setFsDiscount] = useState('15');
  const [fsEnds, setFsEnds] = useState('');
  const [fsError, setFsError] = useState<string | null>(null);
  const [fsBusy, setFsBusy] = useState(false);

  const [newCode, setNewCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed_poisha'>('percent');
  const [discountValStr, setDiscountValStr] = useState('10');
  const [minCartBdtStr, setMinCartBdtStr] = useState('1500');
  const [expiryDate, setExpiryDate] = useState('2027-12-31');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const productNameById = new Map(
    products.map((p) => [p.id, locale === 'bn' ? p.nameBn : p.nameEn]),
  );

  const extractErrorMessage = useCallback(
    (err: unknown): string =>
      err instanceof Error
        ? err.message.replace(/^API \d+:\s*/, '')
        : handleApiError(err),
    [handleApiError],
  );

  const loadReviews = useCallback(async () => {
    if (!session) return;
    setReviewsLoading(true);
    setReviewError(null);
    try {
      const rows = await repositories.reviews.listAdmin(session);
      setReviews(rows);
    } catch (err) {
      setReviewError(extractErrorMessage(err));
    } finally {
      setReviewsLoading(false);
    }
  }, [session, extractErrorMessage]);

  const loadNewsletterSubscribers = useCallback(async () => {
    if (!session) return;
    setNewsletterError(null);
    try {
      const rows = await repositories.newsletter.listAdmin(session);
      setNewsletterSubscribers(rows);
    } catch (err) {
      setNewsletterError(extractErrorMessage(err));
    }
  }, [session, extractErrorMessage]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    void loadNewsletterSubscribers();
  }, [loadNewsletterSubscribers]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void repositories.settings
      .listCoupons(session)
      .then((rows) => {
        if (!cancelled) setCoupons(rows);
      })
      .catch((err) => {
        if (!cancelled) setCouponError(handleApiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session, handleApiError]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const token = mockDbStore.loadSession()?.token;
    void fetch(`${API_BASE}/flash-sales/admin`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.json())
      .then((rows) => { if (!cancelled && Array.isArray(rows)) setFlashSales(rows); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [session]);

  async function handleCreateFlashSale(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setFsError(null);
    const discount = Number(fsDiscount);
    if (!fsTitle.trim()) { setFsError('Title is required.'); return; }
    if (!Number.isFinite(discount) || discount <= 0 || discount > 90) { setFsError('Discount must be 1-90%.'); return; }
    if (!fsEnds) { setFsError('End date required.'); return; }
    setFsBusy(true);
    try {
      const token = mockDbStore.loadSession()?.token;
      const res = await fetch(`${API_BASE}/flash-sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ title: fsTitle.trim(), discountPercent: discount, endsAt: `${fsEnds}T23:59:59.000Z` }),
      });
      if (!res.ok) throw new Error(await res.text());
      const created = (await res.json()) as FlashSale;
      setFlashSales((prev) => [created, ...prev]);
      setFsTitle('');
      setSavedNotice(
        `Flash sale "${locale === 'bn' ? created.titleBn : created.titleEn}" created.`,
      );
    } catch (err) {
      setFsError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setFsBusy(false);
    }
  }

  async function handleToggleFlashSale(fs: FlashSale) {
    if (!session) return;
    setFsBusy(true);
    try {
      const token = mockDbStore.loadSession()?.token;
      const res = await fetch(`${API_BASE}/flash-sales/${fs.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ isActive: !fs.isActive }),
      });
      if (!res.ok) throw new Error(await res.text());
      const updated = await res.json();
      setFlashSales((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
    } catch (err) {
      setFsError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setFsBusy(false);
    }
  }

  async function handleDeleteFlashSale(fs: FlashSale) {
    if (!session) return;
    setFsBusy(true);
    try {
      const token = mockDbStore.loadSession()?.token;
      const res = await fetch(`${API_BASE}/flash-sales/${fs.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(await res.text());
      setFlashSales((prev) => prev.filter((f) => f.id !== fs.id));
      setSavedNotice(`Flash sale "${locale === 'bn' ? fs.titleBn : fs.titleEn}" deleted.`);
    } catch (err) {
      setFsError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setFsBusy(false);
    }
  }

  async function handleToggleCoupon(coupon: Coupon) {
    if (!session) return;
    setCouponError(null);
    setCouponBusy(true);
    try {
      const updated = await repositories.settings.setCouponActive(
        session,
        coupon.id,
        !coupon.isActive,
      );
      setCoupons((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setCouponError(handleApiError(err));
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleDeleteCoupon(coupon: Coupon) {
    if (!session) return;
    setCouponError(null);
    setCouponBusy(true);
    try {
      await repositories.settings.deleteCoupon(session, coupon.id);
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      setSavedNotice(`Coupon ${coupon.code} deleted.`);
    } catch (err) {
      setCouponError(handleApiError(err));
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleCreateCoupon(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setCouponError(null);
    setSavedNotice(null);

    const code = newCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const numericVal = Number(discountValStr);
    const minCartBdt = Number(minCartBdtStr);

    if (code.length < 3) {
      setCouponError('Coupon code must be at least 3 letters/numbers.');
      return;
    }
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      setCouponError('Enter a positive discount value.');
      return;
    }
    if (discountType === 'percent' && numericVal > 90) {
      setCouponError('Percentage discount cannot exceed 90%.');
      return;
    }
    if (!Number.isFinite(minCartBdt) || minCartBdt < 0) {
      setCouponError('Minimum cart amount cannot be negative.');
      return;
    }
    if (!expiryDate || Number.isNaN(new Date(`${expiryDate}T23:59:59.000Z`).getTime())) {
      setCouponError('Choose a valid expiry date.');
      return;
    }

    setCouponBusy(true);
    try {
      const created = await repositories.settings.createCoupon(session, {
        code,
        discountType,
        discountValue: discountType === 'percent' ? Math.round(numericVal) : toPoisha(numericVal),
        minCartPoisha: toPoisha(minCartBdt),
        expiresAt: `${expiryDate}T23:59:59.000Z`,
      });
      setCoupons((prev) => [created, ...prev]);
      setNewCode('');
      setSavedNotice(`Coupon ${created.code} created and active in storefront cart.`);
    } catch (err) {
      setCouponError(
        err instanceof Error ? err.message.replace(/^API \d+:\s*/, '') : handleApiError(err),
      );
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleSaveReply(rev: Review) {
    if (!session) return;
    const draft = (replyDrafts[rev.id] ?? rev.sellerReply ?? '').trim();
    if (!draft) {
      setReviewError('Reply cannot be empty.');
      return;
    }
    setReviewBusyId(rev.id);
    setReviewError(null);
    try {
      const updated = await repositories.reviews.reply(session, rev.id, draft);
      setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSavedNotice('Seller reply updated.');
    } catch (err) {
      setReviewError(extractErrorMessage(err));
    } finally {
      setReviewBusyId(null);
    }
  }

  async function handleToggleHidden(rev: Review) {
    if (!session) return;
    setReviewBusyId(rev.id);
    setReviewError(null);
    try {
      const updated = await repositories.reviews.setApproval(session, rev.id, !rev.isApproved);
      setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setReviewError(extractErrorMessage(err));
    } finally {
      setReviewBusyId(null);
    }
  }

  async function handleDeleteReview(reviewId: string) {
    if (!session) return;
    setReviewBusyId(reviewId);
    setReviewError(null);
    try {
      await repositories.reviews.remove(session, reviewId);
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      setSavedNotice('Review deleted.');
    } catch (err) {
      setReviewError(extractErrorMessage(err));
    } finally {
      setReviewBusyId(null);
    }
  }

  async function handleDeleteSubscriber(subscriber: NewsletterSubscriber) {
    if (!session) return;
    setNewsletterBusyId(subscriber.id);
    setNewsletterError(null);
    try {
      await repositories.newsletter.removeAdmin(session, subscriber.id);
      setNewsletterSubscribers((prev) => prev.filter((row) => row.id !== subscriber.id));
      setSavedNotice(`Newsletter subscriber ${subscriber.email} removed.`);
    } catch (err) {
      setNewsletterError(extractErrorMessage(err));
    } finally {
      setNewsletterBusyId(null);
    }
  }

  const pendingReviewCount = reviews.filter((r) => !r.isApproved).length;
  const visibleReviews =
    reviewFilter === 'all'
      ? reviews
      : reviews.filter((r) => (reviewFilter === 'pending' ? !r.isApproved : r.isApproved));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
          {locale === 'bn' ? 'কুপন ও রিভিউ মডারেশন' : 'Coupons & Review Moderation'}
        </h1>
        <p className="mt-1 text-xs text-secondary">
          {locale === 'bn'
            ? 'ডিসকাউন্ট কুপন তৈরি/চালু-বন্ধ করুন এবং ক্রেতাদের রিভিউয়ে অফিসিয়াল উত্তর দিন।'
            : 'Manage promo codes active in the bag and moderate customer reviews with official store replies.'}
        </p>
      </div>

      {savedNotice && (
        <p
          role="status"
          className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2.5"
        >
          {savedNotice}
        </p>
      )}

      <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            {locale === 'bn' ? 'ফ্ল্যাশ সেল' : 'Flash Sales'} ({formatCount(flashSales.length)})
          </h2>
        </div>
        <form onSubmit={handleCreateFlashSale} className="bg-stone-50 border border-stone-200 rounded-lg p-4 grid gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">Title</label>
            <input type="text" required value={fsTitle} onChange={(e) => setFsTitle(e.target.value)} placeholder="Eid Flash Sale" className="w-full px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">Discount %</label>
            <input type="number" min="1" max="90" required value={fsDiscount} onChange={(e) => setFsDiscount(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg tabular-nums" />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-medium text-stone-600">Ends</label>
            <input type="date" required value={fsEnds} onChange={(e) => setFsEnds(e.target.value)} className="w-full px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button type="submit" disabled={fsBusy} className="btn btn-primary btn-sm w-full">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {fsError && <p role="alert" className="sm:col-span-12 text-xs text-rose-700">{fsError}</p>}
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead className="bg-stone-50 border-y border-stone-200 text-stone-600">
              <tr>
                <th className="py-2.5 px-3 font-medium">Title</th>
                <th className="py-2.5 px-3 font-medium">Discount</th>
                <th className="py-2.5 px-3 font-medium">Ends</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {flashSales.map((f) => (
                <tr key={f.id}>
                  <td className="py-2.5 px-3 font-semibold text-stone-900">{locale === 'bn' ? f.titleBn : f.titleEn}</td>
                  <td className="py-2.5 px-3 text-stone-700">{f.discountPercent}%</td>
                  <td className="py-2.5 px-3 text-stone-600">{new Date(f.endsAt).toLocaleDateString('en-GB')}</td>
                  <td className="py-2.5 px-3">
                    <span className={f.isActive ? 'text-teal-700 font-medium' : 'text-stone-400'}>{f.isActive ? 'Active' : 'Paused'}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" disabled={fsBusy} onClick={() => void handleToggleFlashSale(f)} className="px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 disabled:opacity-50 rounded-md cursor-pointer">
                        {f.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button type="button" disabled={fsBusy}                       onClick={() => void handleDeleteFlashSale(f)} aria-label={`Delete ${locale === 'bn' ? f.titleBn : f.titleEn}`} className="p-1 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 disabled:opacity-50 rounded-md cursor-pointer">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            {locale === 'bn' ? 'প্রোমো কুপনসমূহ' : 'Promo Coupons'} ({formatCount(coupons.length)})
          </h2>
        </div>

        <form
          onSubmit={handleCreateCoupon}
          className="bg-stone-50 border border-stone-200 rounded-lg p-4 grid gap-3 sm:grid-cols-12 items-end"
        >
          <div className="sm:col-span-3 space-y-1">
            <label htmlFor="cpn-code" className="block text-[11px] font-medium text-stone-600">
              Code
            </label>
            <input
              id="cpn-code"
              type="text"
              required
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              placeholder="BOISHAKH10"
              className="w-full px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg font-mono"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="cpn-type" className="block text-[11px] font-medium text-stone-600">
              Type
            </label>
            <select
              id="cpn-type"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed_poisha')}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
            >
              <option value="percent">% Off</option>
              <option value="fixed_poisha">Fixed ৳</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="cpn-val" className="block text-[11px] font-medium text-stone-600">
              Value
            </label>
            <input
              id="cpn-val"
              type="number"
              min="1"
              required
              value={discountValStr}
              onChange={(e) => setDiscountValStr(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg tabular-nums"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="cpn-min" className="block text-[11px] font-medium text-stone-600">
              Min Cart (৳)
            </label>
            <input
              id="cpn-min"
              type="number"
              min="0"
              required
              value={minCartBdtStr}
              onChange={(e) => setMinCartBdtStr(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg tabular-nums"
            />
          </div>
          <div className="sm:col-span-3 flex gap-2 items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="cpn-exp" className="block text-[11px] font-medium text-stone-600">
                Expires
              </label>
              <input
                id="cpn-exp"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={couponBusy}
              className="btn btn-primary btn-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
          {couponError && (
            <p role="alert" className="sm:col-span-12 text-xs text-rose-700">
              {couponError}
            </p>
          )}
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead className="bg-stone-50 border-y border-stone-200 text-stone-600">
              <tr>
                <th className="py-2.5 px-3 font-medium">Code</th>
                <th className="py-2.5 px-3 font-medium">Discount</th>
                <th className="py-2.5 px-3 font-medium">Min Cart</th>
                <th className="py-2.5 px-3 font-medium">Uses</th>
                <th className="py-2.5 px-3 font-medium">Expires</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {coupons.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold text-stone-900">{c.code}</td>
                  <td className="py-2.5 px-3 text-stone-700">
                    {c.discountType === 'percent'
                      ? `${c.discountValue}%`
                      : formatPrice(c.discountValue)}
                  </td>
                  <td className="py-2.5 px-3 text-stone-700">{formatPrice(c.minCartPoisha)}</td>
                  <td className="py-2.5 px-3 text-stone-600">
                    {formatCount(c.usedCount)} / {c.maxUses !== null ? formatCount(c.maxUses) : '∞'}
                  </td>
                  <td className="py-2.5 px-3 text-stone-600">
                    {new Date(c.expiresAt).toLocaleDateString('en-GB')}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={c.isActive ? 'text-teal-700 font-medium' : 'text-stone-400'}>
                      {c.isActive ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={couponBusy}
                        onClick={() => void handleToggleCoupon(c)}
                        className="px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 disabled:opacity-50 rounded-md cursor-pointer"
                      >
                        {c.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        disabled={couponBusy}
                        onClick={() => void handleDeleteCoupon(c)}
                        aria-label={`Delete coupon ${c.code}`}
                        className="p-1 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 disabled:opacity-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

            <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-stone-900">
              {locale === 'bn' ? 'ক্রেতাদের রিভিউ মডারেশন' : 'Customer Review Moderation'} ({formatCount(reviews.length)})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: locale === 'bn' ? 'সব' : 'All', count: reviews.length },
                {
                  key: 'pending',
                  label: locale === 'bn' ? 'লুকানো' : 'Pending',
                  count: pendingReviewCount,
                },
                {
                  key: 'approved',
                  label: locale === 'bn' ? 'প্রকাশিত' : 'Approved',
                  count: reviews.length - pendingReviewCount,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setReviewFilter(item.key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                  reviewFilter === item.key
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-700 border-stone-300 hover:border-stone-400'
                }`}
              >
                {item.label} ({formatCount(item.count)})
              </button>
            ))}
          </div>
        </div>

        {reviewError && (
          <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {reviewError}
          </p>
        )}

        {reviewsLoading ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn' ? 'রিভিউ লোড হচ্ছে…' : 'Loading reviews…'}
          </p>
        ) : visibleReviews.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn'
              ? 'এই তালিকায় কোনো রিভিউ নেই।'
              : 'No reviews in this view.'}
          </p>
        ) : (
          <div className="space-y-3">
            {visibleReviews.map((rev) => (
              <div
                key={rev.id}
                className={`border rounded-lg p-4 space-y-3 ${
                  !rev.isApproved ? 'border-stone-200 bg-stone-50 opacity-80' : 'border-stone-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-stone-900">
                      {rev.customerName} ·{' '}
                      <span className="font-normal text-stone-500">
                        {new Date(rev.createdAt).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-GB')}
                      </span>{' '}
                      · <span className="text-amber-600">★ {rev.rating.toFixed(1)}</span>
                      {rev.verifiedPurchase && (
                        <span className="text-teal-700 font-medium"> · Verified Buyer</span>
                      )}
                    </p>
                    <p className="text-[11px] text-teal-700 font-medium">
                      {locale === 'bn'
                        ? rev.productNameBn || productNameById.get(rev.productId) || rev.productId
                        : rev.productName || productNameById.get(rev.productId) || rev.productId}
                      {!rev.isApproved ? ' · Hidden from storefront' : ' · Approved'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={reviewBusyId === rev.id}
                      onClick={() => void handleToggleHidden(rev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      {rev.isApproved ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {rev.isApproved ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      disabled={reviewBusyId === rev.id}
                      onClick={() => void handleDeleteReview(rev.id)}
                      aria-label="Delete review"
                      className="p-1.5 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-stone-700 leading-relaxed">{rev.comment}</p>

                {rev.photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {rev.photoUrls.map((url, idx) => (
                      <img
                        key={`${rev.id}-photo-${idx}`}
                        src={url}
                        alt={`Photo by ${rev.customerName}`}
                        className="w-20 h-20 object-cover rounded-lg border border-stone-200"
                      />
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    maxLength={1000}
                    value={replyDrafts[rev.id] ?? rev.sellerReply ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                    }
                    placeholder="Write official Alpona store reply..."
                    className="flex-1 px-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={reviewBusyId === rev.id}
                    onClick={() => void handleSaveReply(rev)}
                    className="btn btn-primary btn-sm disabled:opacity-50"
                  >
                    Save Reply
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            {locale === 'bn' ? 'নিউজলেটার সাবস্ক্রাইবার' : 'Newsletter Subscribers'} ({formatCount(newsletterSubscribers.length)})
          </h2>
        </div>

        {newsletterError && (
          <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {newsletterError}
          </p>
        )}

        {newsletterSubscribers.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn'
              ? 'এখনো কোনো নিউজলেটার সাবস্ক্রাইবার নেই। ফুটার ফর্ম থেকে সাবস্ক্রাইব করলে এখানে দেখা যাবে।'
              : 'No newsletter subscribers yet. Sign-ups from the storefront footer will appear here.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-stone-50 border-y border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Email</th>
                  <th className="py-2.5 px-3 font-medium">Subscribed</th>
                  <th className="py-2.5 px-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {newsletterSubscribers.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-2.5 px-3 font-medium text-stone-900">{sub.email}</td>
                    <td className="py-2.5 px-3 text-stone-600">
                      {new Date(sub.createdAt).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-GB')}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={newsletterBusyId === sub.id}
                        onClick={() => void handleDeleteSubscriber(sub)}
                        aria-label={`Remove subscriber ${sub.email}`}
                        className="p-1 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 disabled:opacity-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
