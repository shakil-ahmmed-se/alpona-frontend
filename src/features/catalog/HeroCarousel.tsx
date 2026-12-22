/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { HERO_BANNER_IMAGE } from '../../mocks/seed';
import { ProductImageFrame } from '../../shared/ui/Primitives';

interface HeroSlide {
  id: string;
  categorySlug: string;
  eyebrowEn: string;
  eyebrowBn: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  ctaEn: string;
  ctaBn: string;
  imageUrl: string;
  imageAlt: string;
  captionEn: string;
  captionBn: string;
}

const HERO_SLIDES: ReadonlyArray<HeroSlide> = [
  {
    id: 'atelier',
    categorySlug: 'all',
    eyebrowEn: 'Dhaka & Chattogram · Storefront + Outlet Pickup',
    eyebrowBn: 'ঢাকা ও চট্টগ্রাম · অনলাইন ও আউটলেট পিকআপ',
    titleEn: 'Handloom Craft & Everyday Apparel Across Three City Outlets',
    titleBn: 'তিনটি সিটি আউটলেটে হস্ততাঁত শিল্প ও প্রতিদিনের পোশাক',
    bodyEn:
      'Browse authentic Bangladeshi Panjabi, Jamdani, Kurtis, and everyday cotton essentials with live branch stock and bKash, SSLCommerz, or Cash on Delivery.',
    bodyBn:
      'লাইভ আউটলেট স্টকসহ খাঁটি দেশি পাঞ্জাবি, জামদানি, কুর্তি ও কটন পোশাক ব্রাউজ করুন এবং বিকাশ, SSLCommerz বা ক্যাশ অন ডেলিভারিতে অর্ডার করুন।',
    ctaEn: 'Explore Collection',
    ctaBn: 'কালেকশন দেখুন',
    imageUrl: HERO_BANNER_IMAGE,
    imageAlt: 'Alpona Dhaka fashion atelier displaying handloom jamdani and embroidered panjabi',
    captionEn: 'Dhanmondi · Uttara · Chattogram GEC',
    captionBn: 'ধানমন্ডি · উত্তরা · চট্টগ্রাম জিইসি',
  },
  {
    id: 'panjabi',
    categorySlug: 'men',
    eyebrowEn: 'Festive & Heritage Edit · Men',
    eyebrowBn: 'উৎসব ও ঐতিহ্যবাহী কালেকশন · পুরুষ',
    titleEn: 'Embroidered Cotton & Jamdani Placket Panjabi',
    titleBn: 'এমব্রয়ডারি কটন ও জামদানি প্ল্যাকেট পাঞ্জাবি',
    bodyEn:
      'Breathable combed cotton and Cumilla khadi weaves tailored for Dhaka weather, ready for 2-hour outlet pickup or same-day city dispatch.',
    bodyBn:
      'গরম আবহাওয়ার উপযোগী আরামদায়ক কটন ও কুমিল্লা খাদি বুননের পাঞ্জাবি—২ ঘণ্টায় আউটলেট পিকআপ বা হোম ডেলিভারিতে।',
    ctaEn: 'Shop Men’s Collection',
    ctaBn: 'পুরুষদের কালেকশন দেখুন',
    imageUrl: '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
    imageAlt: 'Alpona embroidered cotton panjabi menswear studio showcase',
    captionEn: 'Starting from ৳1,650 · Sizes S–XL',
    captionBn: 'শুরু ৳১,৬৫০ থেকে · সাইজ S–XL',
  },
  {
    id: 'women',
    categorySlug: 'women',
    eyebrowEn: 'Artisan Weaves · Women',
    eyebrowBn: 'হস্তশিল্প ও প্রতিদিনের স্টাইল · নারী',
    titleEn: 'Dhakai Jamdani Sarees, Kurtis & Three-Piece Sets',
    titleBn: 'ঢাকাই জামদানি শাড়ি, কুর্তি ও থ্রি-পিস সেট',
    bodyEn:
      'Loom-finished half-silk jamdani and hand-block cotton kurtis with shareable color-specific galleries and F-commerce instant support.',
    bodyBn:
      'হাতে বোনা হাফ-সিল্ক জামদানি এবং হ্যান্ড-ব্লক কটন কুর্তি, প্রতিটি রঙের আলাদা গ্যালারি ও দ্রুত ডেলিভারিসহ।',
    ctaEn: 'Shop Women’s Edit',
    ctaBn: 'নারীদের কালেকশন দেখুন',
    imageUrl: '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
    imageAlt: 'Alpona women handloom jamdani saree and embroidered kurti edit',
    captionEn: 'Artisan Jamdani & Linen Kurtis',
    captionBn: 'কারিগরী জামদানি ও লিনেন কুর্তি',
  },
  {
    id: 'casual-kids',
    categorySlug: 'kids',
    eyebrowEn: 'Everyday Cotton · Kids & Essentials',
    eyebrowBn: 'নরম কটন ও প্রতিদিনের পোশাক · শিশু',
    titleEn: 'Soft Combed Cotton & Playful Everyday Essentials',
    titleBn: 'শিশুদের জন্য কোমল ও আরামদায়ক কটন পোশাক',
    bodyEn:
      'Gentle 100% organic cotton sets, playful prints, and easy 7-day size exchanges backed by all three city branches.',
    bodyBn:
      'শিশুদের ত্বকের উপযোগী ১০০% অর্গানিক কটন পোশাক এবং তিনটি শাখা থেকেই সহজ ৭-দিনের সাইজ এক্সচেঞ্জ।',
    ctaEn: 'Shop Kids Wear',
    ctaBn: 'শিশুদের পোশাক দেখুন',
    imageUrl: '/src/assets/images/kids_cotton_apparel_1797252665030.jpg',
    imageAlt: 'Soft combed cotton kids apparel collection at Alpona',
    captionEn: 'Ages 2Y–8Y · 100% Cotton',
    captionBn: 'বয়স ২–৮ বছর · ১০০% কটন',
  },
];

interface HeroCarouselProps {
  onSelectCategory: (categorySlug: string) => void;
  onTrackOrder: () => void;
}

export function HeroCarousel({ onSelectCategory, onTrackOrder }: HeroCarouselProps) {
  const { locale, dict, formatCount } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const totalSlides = HERO_SLIDES.length;
  const activeSlide = HERO_SLIDES[activeIndex];

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, 5500);
    return () => clearInterval(timer);
  }, [paused, totalSlides]);

  function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={locale === 'bn' ? 'বিশেষ কালেকশন স্লাইডার' : 'Featured Collections Carousel'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={handleKeyDown}
      className="grid gap-8 lg:grid-cols-12 items-stretch"
    >
      <div className="lg:col-span-5 flex flex-col justify-between space-y-5 py-2">
        <div className="space-y-4">
          <p className="text-xs font-medium tracking-wide text-teal-700">
            {locale === 'bn' ? activeSlide.eyebrowBn : activeSlide.eyebrowEn}
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 leading-tight [text-wrap:balance]">
            {locale === 'bn' ? activeSlide.titleBn : activeSlide.titleEn}
          </h1>
          <p className="text-base text-stone-600 leading-relaxed">
            {locale === 'bn' ? activeSlide.bodyBn : activeSlide.bodyEn}
          </p>
        </div>

        <div className="space-y-5 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectCategory(activeSlide.categorySlug)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {locale === 'bn' ? activeSlide.ctaBn : activeSlide.ctaEn}
            </button>
            <button
              type="button"
              onClick={onTrackOrder}
              className="px-5 py-2.5 text-sm font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {dict.actions.trackOrderBtn}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-stone-200">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose slide">
              {HERO_SLIDES.map((slide, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`Slide ${idx + 1}: ${locale === 'bn' ? slide.titleBn : slide.titleEn}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      isSelected ? 'w-7 bg-teal-700' : 'w-2 bg-stone-300 hover:bg-stone-400'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-stone-500 tabular-nums mr-1">
                {formatCount(activeIndex + 1).padStart(2, '0')} / {formatCount(totalSlides).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume auto-slide' : 'Pause auto-slide'}
                className="p-1.5 text-stone-600 hover:text-stone-900 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="p-1.5 text-stone-700 hover:text-stone-900 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="p-1.5 text-stone-700 hover:text-stone-900 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-stone-200 bg-stone-200 aspect-[16/10] lg:aspect-auto lg:min-h-[380px]">
        <div
          className="flex h-full transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {HERO_SLIDES.map((slide, idx) => (
            <div key={slide.id} className="w-full h-full shrink-0 relative">
              <ProductImageFrame
                src={slide.imageUrl}
                alt={slide.imageAlt}
                loading={idx === 0 ? 'eager' : 'lazy'}
                fetchPriority={idx === 0 ? 'high' : 'low'}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-stone-950/70 via-stone-950/25 to-transparent px-5 py-4 flex items-end justify-between gap-4">
                <div className="text-white space-y-0.5 min-w-0">
                  <p className="text-[11px] font-medium text-stone-200 truncate">
                    {locale === 'bn' ? slide.eyebrowBn : slide.eyebrowEn}
                  </p>
                  <p className="text-sm font-semibold truncate">
                    {locale === 'bn' ? slide.captionBn : slide.captionEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategory(slide.categorySlug)}
                  className="hidden sm:inline-flex px-3 py-1.5 text-xs font-medium text-stone-900 bg-white/95 hover:bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {locale === 'bn' ? slide.ctaBn : slide.ctaEn}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
