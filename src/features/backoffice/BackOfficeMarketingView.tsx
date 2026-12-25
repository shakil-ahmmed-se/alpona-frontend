/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, MessageSquare, Plus, Tag, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { mockDbStore } from '../../services/mockDb';
import type { Coupon, Product } from '../../shared/types/domain';
import { toPoisha } from '../../shared/utils/money';
import {
  deleteUserReview,
  loadAllUserReviews,
  saveSellerReply,
  toggleReviewHidden,
  type ProductReviewEntry,
} from '../catalog/productReviews';

interface BackOfficeMarketingViewProps {
  products: Product[];
}

export function BackOfficeMarketingView({ products }: BackOfficeMarketingViewProps) {
  const { locale, formatPrice, formatCount } = useI18n();
  const { session, handleApiError } = useAuth();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<ProductReviewEntry[]>(() => loadAllUserReviews());

  interface FlashSale { id: string; title: string; discountPercent: number; startsAt: string; endsAt: string; isActive: boolean; }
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
    void fetch('/api/v1/flash-sales/admin', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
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
      const res = await fetch('/api/v1/flash-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ title: fsTitle.trim(), discountPercent: discount, endsAt: `${fsEnds}T23:59:59.000Z` }),
      });
      if (!res.ok) throw new Error(await res.text());
      const created = await res.json();
      setFlashSales((prev) => [created, ...prev]);
      setFsTitle('');
      setSavedNotice(`Flash sale "${created.title}" created.`);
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
      const res = await fetch(`/api/v1/flash-sales/${fs.id}`, {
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
      const res = await fetch(`/api/v1/flash-sales/${fs.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(await res.text());
      setFlashSales((prev) => prev.filter((f) => f.id !== fs.id));
      setSavedNotice(`Flash sale "${fs.title}" deleted.`);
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

  function handleSaveReply(reviewId: string) {
    const draft = replyDrafts[reviewId] ?? '';
    const updated = saveSellerReply(reviewId, draft);
    setReviews(updated);
    setSavedNotice('Seller reply updated.');
  }

  function handleToggleHidden(reviewId: string) {
    setReviews(toggleReviewHidden(reviewId));
  }

  function handleDeleteReview(reviewId: string) {
    setReviews(deleteUserReview(reviewId));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">
          {locale === 'bn' ? 'কুপন ও রিভিউ মডারেশন' : 'Coupons & Review Moderation'}
        </h1>
        <p className="text-xs text-stone-500 mt-0.5">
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
            <button type="submit" disabled={fsBusy} className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer">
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
                  <td className="py-2.5 px-3 font-semibold text-stone-900">{f.title}</td>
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
                      <button type="button" disabled={fsBusy} onClick={() => void handleDeleteFlashSale(f)} aria-label={`Delete ${f.title}`} className="p-1 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 disabled:opacity-50 rounded-md cursor-pointer">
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
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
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
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            {locale === 'bn' ? 'ক্রেতাদের রিভিউ মডারেশন' : 'Customer Review Moderation'} ({formatCount(reviews.length)})
          </h2>
        </div>

        {reviews.length === 0 ? (
          <p className="text-xs text-stone-500">
            {locale === 'bn'
              ? 'এখনো কোনো নতুন ক্রেতা রিভিউ জমা হয়নি। যেকোনো পণ্যের পৃষ্ঠা থেকে রিভিউ দিলে এখানে দেখাবে।'
              : 'No shopper-submitted reviews yet. Submit a review on any product page to test moderation and seller replies here.'}
          </p>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className={`border rounded-lg p-4 space-y-3 ${
                  rev.hidden ? 'border-stone-200 bg-stone-50 opacity-75' : 'border-stone-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-stone-900">
                      {rev.authorName} · <span className="font-normal text-stone-500">{rev.city}</span> ·{' '}
                      <span className="text-amber-600">★ {rev.rating.toFixed(1)}</span>
                    </p>
                    <p className="text-[11px] text-teal-700 font-medium">
                      {productNameById.get(rev.productId) ?? rev.productId}
                      {rev.hidden ? ' · Hidden from storefront' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleHidden(rev.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-md cursor-pointer"
                    >
                      {rev.hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      {rev.hidden ? 'Show' : 'Hide'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteReview(rev.id)}
                      aria-label="Delete review"
                      className="p-1.5 text-rose-700 bg-white border border-stone-300 hover:border-rose-300 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-stone-700 leading-relaxed">{rev.comment}</p>

                {rev.photoDataUrl && (
                  <img
                    src={rev.photoDataUrl}
                    alt={`Photo by ${rev.authorName}`}
                    className="w-20 h-20 object-cover rounded-lg border border-stone-200"
                  />
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={replyDrafts[rev.id] ?? rev.sellerReply ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                    }
                    placeholder="Write official Alpona store reply..."
                    className="flex-1 px-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveReply(rev.id)}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Save Reply
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
