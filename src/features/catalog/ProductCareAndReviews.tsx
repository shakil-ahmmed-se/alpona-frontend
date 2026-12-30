/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Copy, ImagePlus, MessageCircle, ShieldCheck, Star, X } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import type { Product, Review } from '../../shared/types/domain';
import { buildCustomerWhatsAppOrderText } from './productReviews';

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

/** Review photo payloads travel as JSON data URLs; keep them safely under the API body limit. */
const MAX_REVIEW_PHOTO_CHARS = 85_000;

function extractErrorMessage(err: unknown): string {
  return err instanceof Error
    ? err.message.replace(/^API \d+:\s*/, '')
    : 'Something went wrong. Please try again.';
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
  const { session } = useAuth();
  const [internalTab, setInternalTab] = useState<ProductInfoTab>('reviews');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: ProductInfoTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState(session?.user.name ?? '');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  const productName = locale === 'bn' ? product.nameBn : product.nameEn;

  useEffect(() => {
    let cancelled = false;
    setReviewsLoading(true);
    setReviewsError(null);
    void repositories.reviews
      .listApproved(product.id)
      .then((rows) => {
        if (!cancelled) setReviews(rows);
      })
      .catch((err) => {
        if (!cancelled) setReviewsError(extractErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product.id]);

  useEffect(() => {
    if (session?.user.name) {
      setAuthorName((prev) => prev || session.user.name);
    }
  }, [session?.user.name]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return product.rating;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / reviews.length).toFixed(1));
  }, [reviews, product.rating]);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError(locale === 'bn' ? 'শুধু ছবির ফাইল নির্বাচন করুন।' : 'Please choose an image file.');
      return;
    }
    if (file.size > 5_000_000) {
      setPhotoError(
        locale === 'bn' ? 'ছবির আকার ৫MB এর কম হতে হবে।' : 'Photo must be smaller than 5MB.',
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (dataUrl.length <= MAX_REVIEW_PHOTO_CHARS) {
            setPhotoDataUrl(dataUrl);
          } else {
            setPhotoError(
              locale === 'bn'
                ? 'ছবিটি ছোট করে আবার চেষ্টা করুন।'
                : 'Please choose a smaller photo.',
            );
          }
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.72;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > MAX_REVIEW_PHOTO_CHARS && quality > 0.25) {
          quality -= 0.1;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        if (out.length > MAX_REVIEW_PHOTO_CHARS) {
          setPhotoError(
            locale === 'bn'
              ? 'ছবিটি অনেক বড়। ছোট ছবি নির্বাচন করুন।'
              : 'Photo is still too large. Please choose a smaller image.',
          );
          return;
        }
        setPhotoDataUrl(out);
      };
      img.onerror = () => {
        setPhotoError(
          locale === 'bn' ? 'ছবিটি পড়া যায়নি।' : 'Could not read that image file.',
        );
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) {
      setSubmitError(
        locale === 'bn'
          ? 'রিভিউ জমা দিতে অনুগ্রহ করে সাইন ইন করুন।'
          : 'Please sign in to submit a review.',
      );
      return;
    }
    if (!comment.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(false);
    try {
      const created = await repositories.reviews.create(session, {
        productId: product.id,
        rating,
        comment: comment.trim(),
        ...(authorName.trim() ? { customerName: authorName.trim() } : {}),
        ...(photoDataUrl ? { photoUrls: [photoDataUrl] } : {}),
      });
      setReviews((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setComment('');
      setRating(5);
      setPhotoDataUrl(undefined);
      setPhotoError(null);
      setSubmitSuccess(true);
    } catch (err) {
      setSubmitError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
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
            {dict.pdp.reviewsTitle} ({formatCount(reviews.length)})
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
            · {formatCount(reviews.length)} {locale === 'bn' ? 'রিভিউ' : 'reviews'}
          </span>
        </div>
      </div>

      {activeTab === 'reviews' && (
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 space-y-3">
            {reviewsLoading && (
              <p className="text-xs text-stone-500">
                {locale === 'bn' ? 'রিভিউ লোড হচ্ছে…' : 'Loading reviews…'}
              </p>
            )}
            {reviewsError && (
              <p role="alert" className="text-xs text-rose-700">
                {reviewsError}
              </p>
            )}
            {!reviewsLoading && !reviewsError && reviews.length === 0 && (
              <p className="text-xs text-stone-500">
                {locale === 'bn'
                  ? 'এই পণ্যের জন্য এখনো কোনো রিভিউ নেই। প্রথম রিভিউ আপনিই লিখুন।'
                  : 'No reviews for this product yet. Be the first to share your experience.'}
              </p>
            )}
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="border border-stone-200 rounded-lg p-4 space-y-1.5 bg-stone-50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-stone-900">
                    {rev.customerName}{' '}
                    <span className="font-normal text-stone-500">
                      · {new Date(rev.createdAt).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-GB')}
                    </span>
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
                {rev.photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-1">
                    {rev.photoUrls.map((url, idx) => (
                      <img
                        key={`${rev.id}-photo-${idx}`}
                        src={url}
                        alt={`Customer photo by ${rev.customerName}`}
                        loading="lazy"
                        className="w-24 h-24 object-cover rounded-lg border border-stone-200"
                      />
                    ))}
                  </div>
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

          <div className="lg:col-span-5 space-y-3">
            {session ? (
              <form
                onSubmit={handleSubmitReview}
                className="bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-3"
              >
                <h3 className="text-sm font-semibold text-stone-900">
                  {locale === 'bn' ? 'আপনার মতামত লিখুন' : 'Write a Customer Review'}
                </h3>
                <div className="space-y-1">
                  <label htmlFor="review-author" className="block text-[11px] font-medium text-stone-600">
                    {locale === 'bn' ? 'আপনার নাম' : 'Your Name'}
                  </label>
                  <input
                    id="review-author"
                    type="text"
                    required
                    maxLength={80}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Nadia Rahman"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                  />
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
                    maxLength={2000}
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
                    <span>{locale === 'bn' ? 'ছবি যোগ করুন (ঐচ্ছিক)' : 'Attach photo (optional)'}</span>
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

                {submitError && (
                  <p role="alert" className="text-[11px] text-rose-700">
                    {submitError}
                  </p>
                )}
                {submitSuccess && (
                  <p role="status" className="text-[11px] text-teal-700">
                    {locale === 'bn'
                      ? 'ধন্যবাদ! আপনার রিভিউ প্রকাশিত হয়েছে।'
                      : 'Thank you! Your review has been published.'}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {submitting
                    ? locale === 'bn'
                      ? 'জমা হচ্ছে…'
                      : 'Submitting…'
                    : locale === 'bn'
                      ? 'রিভিউ প্রকাশ করুন'
                      : 'Submit Review'}
                </button>
              </form>
            ) : (
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-stone-900">
                  {locale === 'bn' ? 'রিভিউ লিখতে চান?' : 'Share your experience'}
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {locale === 'bn'
                    ? 'রিভিউ জমা দিতে অনুগ্রহ করে আপনার অ্যাকাউন্টে সাইন ইন করুন।'
                    : 'Please sign in to your account to submit a review.'}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg">
                {locale === 'bn' ? 'হোয়াটসঅ্যাপে পাঠান' : 'Send on WhatsApp'}
              </a>
              <a href={messengerHref} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg">
                {locale === 'bn' ? 'মেসেঞ্জারে পাঠান' : 'Send on Messenger'}
              </a>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'care' && (
        <div className="grid gap-6 md:grid-cols-2 text-xs text-stone-700 leading-relaxed">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">
              {locale === 'bn' ? 'কাপড়ের যত্ন ও বুনন' : 'Fabric Care & Craftsmanship'}
            </h3>
            <p>
              <strong className="text-stone-900">{dict.pdp.fabricLabel}:</strong> {product.fabric} ·{' '}
              {product.brand}
            </p>
            <ul className="list-disc pl-4 space-y-1 text-stone-600">
              <li>
                {locale === 'bn'
                  ? 'হালকা ডিটারজেন্ট দিয়ে ঠান্ডা পানিতে হাতে ধুয়ে ছায়ায় শুকান।'
                  : 'Gentle hand wash or delicate cold cycle using mild liquid detergent.'}
              </li>
              <li>
                {locale === 'bn'
                  ? 'সরাসরি রোদে না শুকিয়ে ভেতর দিক দিয়ে মাঝারি তাপে ইস্ত্রি করুন।'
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
                  ? 'অব্যবহৃত অবস্থায় হ্যাংট্যাগসহ ৭ দিনের মধ্যে ধানমন্ডি, উত্তরা বা চট্টগ্রাম জিইসি আউটলেটে সাইজ পরিবর্তন করতে পারবেন।'
                  : 'Exchange unworn items with original tags within 7 days at Dhanmondi, Uttara, or Chattogram GEC outlets.'}
              </li>
              <li>
                {locale === 'bn'
                  ? 'ঢাকার ভেতরে ২৪–৪৮ ঘণ্টা ডেলিভারি ও ক্যাশ অন ডেলিভারির সময় পার্সেল যাচাইয়ের সুবিধা।'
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
                ? 'মেসেঞ্জার / হোয়াটসঅ্যাপে দ্রুত অর্ডার কনসিয়ার্জ'
                : 'Order via Facebook Messenger or WhatsApp'}
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              {locale === 'bn'
                ? 'নিচের বার্তাটি কপি করে আমাদের আলপনা ফেসবুক পেজ বা হোয়াটসঅ্যাপে পাঠালে স্টাফরা সরাসরি অর্ডার তৈরি করে দিবে।'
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
                  {locale === 'bn' ? 'মেসেজ কপি হয়েছে' : 'Order Message Copied'}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {locale === 'bn' ? 'হোয়াটসঅ্যাপ / FB মেসেজ কপি করুন' : 'Copy Order Message'}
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
