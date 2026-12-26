/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Copy, ImagePlus, MessageCircle, ShieldCheck, Star, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import type { Product } from '../../shared/types/domain';
import {
  buildCustomerWhatsAppOrderText,
  getSeededProductReviews,
  loadUserProductReviews,
  saveUserProductReview,
  type ProductReviewEntry,
} from './productReviews';

export type ProductInfoTab = 'care' | 'reviews' | 'fcommerce';

interface ProductCareAndReviewsProps {
  product: Product;
  selectedColor: string | null;
  selectedSize: string | null;
  selectedSku: string | null;
  qty: number;
  unitPriceFormatted: string;
  activeTab?: ProductInfoTab;
  onTabChange?: (tab: ProductInfoTab) => void;
}

export function ProductCareAndReviews({
  product,
  selectedColor,
  selectedSize,
  selectedSku,
  qty,
  unitPriceFormatted,
  activeTab: controlledTab,
  onTabChange,
}: ProductCareAndReviewsProps) {
  const { locale, dict, formatCount } = useI18n();
  const [internalTab, setInternalTab] = useState<ProductInfoTab>('reviews');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: ProductInfoTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [userReviews, setUserReviews] = useState<ProductReviewEntry[]>(() =>
    loadUserProductReviews(product.id),
  );
  const [authorName, setAuthorName] = useState('');
  const [city, setCity] = useState('Dhaka');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  const productName = locale === 'bn' ? product.nameBn : product.nameEn;

  const allReviews = useMemo(() => {
    const seeded = getSeededProductReviews(product.id, productName, product.rating);
    return [...userReviews, ...seeded];
  }, [product.id, product.rating, productName, userReviews]);

  const avgRating = useMemo(() => {
    if (allReviews.length === 0) return product.rating;
    const sum = allReviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / allReviews.length).toFixed(1));
  }, [allReviews, product.rating]);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError(locale === 'bn' ? 'শুধু ছবির ফাইল নির্বাচন করুন।' : 'Please choose an image file.');
      return;
    }
    if (file.size > 400_000) {
      setPhotoError(
        locale === 'bn' ? 'ছবির আকার ৪০০KB এর কম হতে হবে।' : 'Photo must be smaller than 400KB.',
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitReview = (e: FormEvent) => {
    e.preventDefault();
    if (!authorName.trim() || !comment.trim()) return;
    const entry: ProductReviewEntry = {
      id: `user-rev-${Date.now()}`,
      productId: product.id,
      authorName: authorName.trim(),
      city: city.trim() || 'Dhaka',
      rating,
      comment: comment.trim(),
      createdAt: new Date().toISOString(),
      verifiedPurchase: false,
      photoDataUrl,
    };
    saveUserProductReview(entry);
    setUserReviews((prev) => [entry, ...prev]);
    setAuthorName('');
    setComment('');
    setRating(5);
    setPhotoDataUrl(undefined);
    setPhotoError(null);
  };

  const whatsappMessage = buildCustomerWhatsAppOrderText({
    productName,
    colorName: selectedColor ?? 'Default',
    size: selectedSize ?? 'Select at chat',
    sku: selectedSku ?? product.slug.toUpperCase(),
    qty,
    priceFormatted: unitPriceFormatted,
    shareUrl: typeof window !== 'undefined' ? window.location.href : '',
  });

  const handleCopyWhatsApp = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(whatsappMessage).catch(() => {});
    }
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 2000);
  };

  const whatsappHref = `https://wa.me/8801994636030?text=${encodeURIComponent(whatsappMessage)}`;
  const messengerHref = `https://m.me/alpona.dhaka?ref=${encodeURIComponent(
    `product:${product.slug}:${selectedSku ?? 'choose-variant'}`,
  )}`;

  return (
    <section
      id="product-info-tabs"
      className="bg-white border border-stone-200 rounded-xl p-6 space-y-5 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-3">
        <div role="tablist" aria-label="Product details" className="flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reviews'}
            onClick={() => setActiveTab('reviews')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reviews'
                ? 'bg-teal-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {dict.pdp.reviewsTitle} ({formatCount(allReviews.length)})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'care'}
            onClick={() => setActiveTab('care')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'care'
                ? 'bg-teal-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {dict.pdp.careTab}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fcommerce'}
            onClick={() => setActiveTab('fcommerce')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'fcommerce'
                ? 'bg-teal-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {dict.pdp.whatsappTab}
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-stone-700 tabular-nums">
          <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
          <span className="font-semibold text-stone-900">{avgRating.toFixed(1)}</span>
          <span className="text-stone-500">
            · {formatCount(allReviews.length)} {locale === 'bn' ? 'রিভিউ' : 'reviews'}
          </span>
        </div>
      </div>

      {activeTab === 'reviews' && (
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 space-y-3">
            {allReviews.map((rev) => (
              <div
                key={rev.id}
                className="border border-stone-200 rounded-lg p-4 space-y-1.5 bg-stone-50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-stone-900">
                    {rev.authorName}{' '}
                    <span className="font-normal text-stone-500">· {rev.city}</span>
                  </div>
                  <div className="flex items-center gap-2 text-amber-600 font-semibold tabular-nums">
                    <span>★ {rev.rating.toFixed(1)}</span>
                    {rev.verifiedPurchase && (
                      <span className="text-teal-700 font-medium">
                        · {locale === 'bn' ? 'যাচাইকৃত ক্রেতা' : 'Verified Buyer'}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-xs text-stone-700 leading-relaxed">{rev.comment}</p>
                {rev.photoDataUrl && (
                  <img
                    src={rev.photoDataUrl}
                    alt={`Customer photo by ${rev.authorName}`}
                    loading="lazy"
                    className="w-24 h-24 object-cover rounded-lg border border-stone-200 mt-1"
                  />
                )}
                {rev.sellerReply && (
                  <div className="mt-2 ml-3 pl-3 border-l-2 border-teal-600 text-[11px] text-stone-600 space-y-0.5">
                    <p className="font-semibold text-teal-800">
                      {locale === 'bn' ? 'আলপনা স্টোরের উত্তর' : 'Alpona Store Reply'}
                    </p>
                    <p>{rev.sellerReply}</p>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSubmitReview}
            className="lg:col-span-5 bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold text-stone-900">
              {locale === 'bn' ? 'আপনার মতামত লিখুন' : 'Write a Customer Review'}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="review-author" className="block text-[11px] font-medium text-stone-600">
                  {locale === 'bn' ? 'আপনার নাম' : 'Your Name'}
                </label>
                <input
                  id="review-author"
                  type="text"
                  required
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Nadia Rahman"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="review-city" className="block text-[11px] font-medium text-stone-600">
                  {locale === 'bn' ? 'এলাকা / শহর' : 'City / Area'}
                </label>
                <input
                  id="review-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Dhanmondi, Dhaka"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="review-rating" className="block text-[11px] font-medium text-stone-600">
                {locale === 'bn' ? 'রেটিং' : 'Rating'}
              </label>
              <select
                id="review-rating"
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="review-comment" className="block text-[11px] font-medium text-stone-600">
                {locale === 'bn' ? 'রিভিউ' : 'Review'}
              </label>
              <textarea
                id="review-comment"
                required
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  locale === 'bn'
                    ? 'কাপড়ের মান ও ফিটিং কেমন লাগলো...'
                    : 'Share fabric feel, sizing fit, and delivery experience...'
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="review-photo"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{locale === 'bn' ? 'ছবি যোগ করুন (ঐচ্ছিক, সর্বোচ্চ ৪০০KB)' : 'Attach photo (optional, max 400KB)'}</span>
              </label>
              <input
                id="review-photo"
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="sr-only"
              />
              {photoError && <p className="text-[11px] text-rose-700">{photoError}</p>}
              {photoDataUrl && (
                <div className="relative inline-block">
                  <img
                    src={photoDataUrl}
                    alt="Selected review preview"
                    className="w-16 h-16 object-cover rounded-lg border border-stone-300"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl(undefined)}
                    aria-label="Remove review photo"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-stone-900 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {locale === 'bn' ? 'রিভিউ প্রকাশ করুন' : 'Submit Review'}
            </button>
            <div className="flex flex-wrap gap-2 pt-1">
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg">
                {locale === 'bn' ? 'হোয়াটসঅ্যাপে পাঠান' : 'Send on WhatsApp'}
              </a>
              <a href={messengerHref} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg">
                {locale === 'bn' ? 'মেসেঞ্জারে পাঠান' : 'Send on Messenger'}
              </a>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'care' && (
        <div className="grid gap-6 md:grid-cols-2 text-xs text-stone-700 leading-relaxed">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">
              {locale === 'bn' ? 'কাপড়ের যত্ন ও বুনন' : 'Fabric Care & Craftsmanship'}
            </h3>
            <p>
              <strong className="text-stone-900">{dict.pdp.fabricLabel}:</strong> {product.fabric} ·{' '}
              {product.brand}
            </p>
            <ul className="list-disc pl-4 space-y-1 text-stone-600">
              <li>
                {locale === 'bn'
                  ? 'হালকা ডিটারজেন্ট দিয়ে ঠান্ডা পানিতে হাতে ধুয়ে ছায়ায় শুকান।'
                  : 'Gentle hand wash or delicate cold cycle using mild liquid detergent.'}
              </li>
              <li>
                {locale === 'bn'
                  ? 'সরাসরি রোদে না শুকিয়ে ভেতর দিক দিয়ে মাঝারি তাপে ইস্ত্রি করুন।'
                  : 'Dry in shade and steam-press inside out to preserve dye richness.'}
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              {locale === 'bn' ? '৭ দিনের সাইজ পরিবর্তন ও রিটার্ন' : '7-Day Exchange & Outlet Return'}
            </h3>
            <ul className="list-disc pl-4 space-y-1 text-stone-600">
              <li>
                {locale === 'bn'
                  ? 'অব্যবহৃত অবস্থায় হ্যাংট্যাগসহ ৭ দিনের মধ্যে ধানমন্ডি, উত্তরা বা চট্টগ্রাম জিইসি আউটলেটে সাইজ পরিবর্তন করতে পারবেন।'
                  : 'Exchange unworn items with original tags within 7 days at Dhanmondi, Uttara, or Chattogram GEC outlets.'}
              </li>
              <li>
                {locale === 'bn'
                  ? 'ঢাকার ভেতরে ২৪–৪৮ ঘণ্টা ডেলিভারি ও ক্যাশ অন ডেলিভারির সময় পার্সেল যাচাইয়ের সুবিধা।'
                  : 'Doorstep parcel inspection supported on Cash on Delivery across Dhaka & Chattogram.'}
              </li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'fcommerce' && (
        <div className="grid gap-5 md:grid-cols-12 items-start">
          <div className="md:col-span-7 space-y-2">
            <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-teal-700" />
              {locale === 'bn'
                ? 'মেসেঞ্জার / হোয়াটসঅ্যাপে দ্রুত অর্ডার কনসিয়ার্জ'
                : 'Order via Facebook Messenger or WhatsApp'}
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              {locale === 'bn'
                ? 'নিচের বার্তাটি কপি করে আমাদের আলপনা ফেসবুক পেজ বা হোয়াটসঅ্যাপে পাঠালে স্টাফরা সরাসরি অর্ডার তৈরি করে দিবে।'
                : 'Copy this pre-filled variant order message and send it to Alpona on WhatsApp or Facebook Messenger for instant assisted checkout.'}
            </p>
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {copiedWhatsApp ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {locale === 'bn' ? 'মেসেজ কপি হয়েছে' : 'Order Message Copied'}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {locale === 'bn' ? 'হোয়াটসঅ্যাপ / FB মেসেজ কপি করুন' : 'Copy Order Message'}
                </>
              )}
            </button>
          </div>
          <pre className="md:col-span-5 text-[11px] font-mono bg-stone-50 border border-stone-200 rounded-lg p-3 whitespace-pre-wrap text-stone-700">
            {whatsappMessage}
          </pre>
        </div>
      )}
    </section>
  );
}
