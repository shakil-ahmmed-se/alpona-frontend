/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { RichText } from '../../shared/ui/RichText';

interface HeroSlide {
  id: string;
  categorySlug: string;
  /** `full` uses a wide environment shot; `right` places a portrait model shot on the right. */
  layout: 'full' | 'right';
  eyebrowEn: string;
  eyebrowBn: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  ctaEn: string;
  ctaBn: string;
  imageUrl: string;
  imagePosition: string;
  imageAlt: string;
}

const HERO_SLIDES: ReadonlyArray<HeroSlide> = [
  {
    id: 'atelier',
    categorySlug: 'all',
    layout: 'full',
    eyebrowEn: 'Dhaka & Chattogram · Storefront + Outlet Pickup',
    eyebrowBn: 'ঢাকা ও চট্টগ্রাম · অনলাইন স্টোর ও আউটলেট পিকআপ',
    titleEn: 'Handloom Craft & Everyday Apparel Across Three City Outlets',
    titleBn: 'তিনটি সিটি আউটলেটে হস্ততাঁত শিল্প ও প্রতিদিনের পোশাক',
    bodyEn:
      'Browse authentic Bangladeshi Panjabi, Jamdani, Kurtis, and everyday cotton essentials with live branch stock and bKash, SSLCommerz, or Cash on Delivery.',
    bodyBn:
      'লাইভ আউটলেট স্টকসহ খাঁটি দেশি পাঞ্জাবি, জামদানি, কুর্তি ও কটন পোশাক ব্রাউজ করুন এবং বিকাশ, SSLCommerz বা ক্যাশ অন ডেলিভারিতে অর্ডার করুন।',
    ctaEn: 'Explore Collection',
    ctaBn: 'কালেকশন দেখুন',
    imageUrl: '/src/assets/images/hero_alpona_atelier_1797252664271.jpg',
    imagePosition: '68% 50%',
    imageAlt:
      'Alpona Dhaka fashion atelier displaying handloom jamdani and embroidered panjabi with models in the background',
  },
  {
    id: 'women',
    categorySlug: 'women',
    layout: 'right',
    eyebrowEn: 'Artisan Weaves · Women',
    eyebrowBn: 'হস্তশিল্প ও প্রতিদিনের স্টাইল · নারী',
    titleEn: 'Dhakai Jamdani, Embroidered Kurtis & Three-Piece Sets',
    titleBn: 'ঢাকাই জামদানি, এমব্রয়ডারি কুর্তি ও থ্রি-পিস সেট',
    bodyEn:
      'Loom-finished half-silk jamdani and hand-block cotton kurtis, styled with dupatta and festive colour — complete with shareable colour-specific galleries.',
    bodyBn:
      'হাতে বোনা হাফ-সিল্ক জামদানি এবং হ্যান্ড-ব্লক কটন কুর্তি, দুপাট্টা ও উৎসবের রঙে সাজানো — প্রতিটি রঙের আলাদা শেয়ারযোগ্য গ্যালারিসহ।',
    ctaEn: 'Shop Women’s Edit',
    ctaBn: 'নারীর কালেকশন দেখুন',
    imageUrl: '/src/assets/images/womens_kurti_fit_1797936689870.jpg',
    imagePosition: '50% 22%',
    imageAlt:
      'Model wearing an embroidered teal kurti with a sheer dupatta from the Alpona women’s collection',
  },
  {
    id: 'men',
    categorySlug: 'men',
    layout: 'right',
    eyebrowEn: 'Festive & Heritage Edit · Men',
    eyebrowBn: 'উৎসব ও ঐতিহ্য কালেকশন · পুরুষ',
    titleEn: 'Embroidered Cotton & Jamdani Placket Panjabi',
    titleBn: 'এমব্রয়ডারি কটন ও জামদানি প্ল্যাকেট পাঞ্জাবি',
    bodyEn:
      'Breathable combed cotton and Cumilla khadi weaves tailored for Dhaka weather — ready for 2-hour outlet pickup or same-day city dispatch.',
    bodyBn:
      'গরম আবহাওয়ার উপযোগী আরামদায়ক কটন ও কুমিল্লা খাদি বুননের পাঞ্জাবি—২ ঘণ্টায় আউটলেট পিকআপ বা একই দিনে শহরে ডেলিভারি।',
    ctaEn: 'Shop Men’s Collection',
    ctaBn: 'পুরুষদের কালেকশন দেখুন',
    imageUrl: '/src/assets/images/mens_panjabi_fit_1797936690205.jpg',
    imagePosition: '50% 18%',
    imageAlt:
      'Model wearing a navy embroidered panjabi with white pyjama from the Alpona menswear collection',
  },
  {
    id: 'kids',
    categorySlug: 'kids',
    layout: 'right',
    eyebrowEn: 'Everyday Cotton · Kids',
    eyebrowBn: 'নরম কটন · শিশুদের পোশাক',
    titleEn: 'Soft Organic Cotton for Play & Celebration',
    titleBn: 'খেলা ও উৎসবের জন্য কোমল অর্গানিক কটন',
    bodyEn:
      'Skin-friendly 100% organic cotton sets with playful prints and easy 7-day size exchanges backed by all three city branches.',
    bodyBn:
      'শিশুদের ত্বকের উপযোগী ১০০% অর্গানিক কটন পোশাক এবং তিনটি শাখা থেকেই সহজ ৭-দিনের সাইজ এক্সচেঞ্জ।',
    ctaEn: 'Shop Kids Wear',
    ctaBn: 'শিশুদের পোশাক দেখুন',
    imageUrl: '/src/assets/images/kids_cotton_fit_1797936701593.jpg',
    imagePosition: '50% 20%',
    imageAlt:
      'Young child wearing a mustard cotton kurta and denim shorts from the Alpona kids collection',
  },
];

const FULL_SLIDE_OVERLAY =
  'linear-gradient(90deg, rgba(12,10,9,0.94) 0%, rgba(12,10,9,0.78) 36%, rgba(12,10,9,0.34) 66%, rgba(12,10,9,0.1) 100%)';
const RIGHT_SLIDE_OVERLAY_MOBILE =
  'linear-gradient(180deg, rgba(12,10,9,0.45) 0%, rgba(12,10,9,0.64) 48%, rgba(12,10,9,0.88) 100%)';
const RIGHT_SLIDE_OVERLAY_DESKTOP =
  'linear-gradient(90deg, #0c0a09 0%, #0c0a09 35%, rgba(12,10,9,0.86) 49%, rgba(12,10,9,0.38) 64%, rgba(12,10,9,0.1) 77%, rgba(12,10,9,0) 88%)';

interface HeroCarouselProps {
  onSelectCategory: (categorySlug: string) => void;
  onTrackOrder: () => void;
}

export interface HeroBannerInput {
  id: string;
  title_en?: string;
  title_bn?: string;
  description_en?: string;
  description_bn?: string;
  desktop_image_url?: string;
  cta_label_en?: string;
  cta_label_bn?: string;
  cta_url?: string;
}

export function HeroCarousel({
  onSelectCategory,
  onTrackOrder,
  banners = [],
}: HeroCarouselProps & { banners?: HeroBannerInput[] }) {
  const { locale, dict, formatCount } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const dynamicSlides: HeroSlide[] = banners
    .filter((b) => Boolean(b.desktop_image_url))
    .map((b) => ({
      id: b.id,
      categorySlug: 'all',
      layout: 'full',
      eyebrowEn: 'Alpona · Featured',
      eyebrowBn: 'আলপনা · নির্বাচিত',
      titleEn: b.title_en || 'Featured Collection',
      titleBn: b.title_bn || b.title_en || 'নির্বাচিত কালেকশন',
      bodyEn: b.description_en || 'Explore our latest curated arrivals.',
      bodyBn: b.description_bn || b.description_en || 'আমাদের নতুন কালেকশন দেখুন।',
      ctaEn: b.cta_label_en || 'Shop Now',
      ctaBn: b.cta_label_bn || b.cta_label_en || 'এখনই কিনুন',
      imageUrl: b.desktop_image_url!,
      imagePosition: 'center center',
      imageAlt: b.title_en || 'Featured banner',
    }));

  const slides = dynamicSlides.length > 0 ? dynamicSlides : HERO_SLIDES;
  const totalSlides = slides.length;
  const activeSlide = slides[activeIndex % totalSlides];

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPaused(true);
    }
  }, []);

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
    }, 6000);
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

  const eyebrow = locale === 'bn' ? activeSlide.eyebrowBn : activeSlide.eyebrowEn;
  const title = locale === 'bn' ? activeSlide.titleBn : activeSlide.titleEn;
  const body = locale === 'bn' ? activeSlide.bodyBn : activeSlide.bodyEn;
  const cta = locale === 'bn' ? activeSlide.ctaBn : activeSlide.ctaEn;

  const trustItems = [
    { icon: MapPin, label: dict.storefront.heroTrustOutlets },
    { icon: Truck, label: dict.storefront.heroTrustDelivery },
    { icon: ShieldCheck, label: dict.storefront.heroTrustPayment },
  ];

  return (
    <section
      aria-roledescription="carousel"
      aria-label={locale === 'bn' ? 'বিশেষ কালেকশন ব্যানার' : 'Featured Collections Banner'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={handleKeyDown}
      className="relative min-w-0 overflow-hidden bg-stone-950 text-white"
    >
      {/* Background image per slide */}
      {slides.map((slide, idx) => {
        const isActive = idx === activeIndex;
        const isRightLayout = slide.layout === 'right';
        const imageWrapperStyle: CSSProperties = isRightLayout
          ? { position: 'absolute', top: 0, bottom: 0, right: 0 }
          : { position: 'absolute', inset: 0 };
        return (
          <div
            key={slide.id}
            aria-hidden={!isActive}
            className={`absolute inset-0 transition-opacity duration-700 ease-out ${
              isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <div
              style={imageWrapperStyle}
              className={isRightLayout ? 'w-full lg:w-[62%]' : 'w-full'}
            >
              <ProductImageFrame
                src={slide.imageUrl}
                alt={isActive ? slide.imageAlt : ''}
                loading={idx === 0 ? 'eager' : 'lazy'}
                fetchPriority={idx === 0 ? 'high' : 'low'}
                style={{ objectPosition: slide.imagePosition }}
                className="w-full h-full object-cover"
              />
            </div>
            {isRightLayout ? (
              <>
                <div
                  aria-hidden="true"
                  className="absolute inset-0 lg:hidden"
                  style={{ background: RIGHT_SLIDE_OVERLAY_MOBILE }}
                />
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute inset-0"
                  style={{ background: RIGHT_SLIDE_OVERLAY_DESKTOP }}
                />
              </>
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{ background: FULL_SLIDE_OVERLAY }}
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-stone-950/25"
            />
          </div>
        );
      })}

      {/* Foreground content */}
      <div className="site-container relative flex min-h-[560px] w-full flex-col justify-center py-12 sm:min-h-[600px] sm:py-16 lg:min-h-[640px]">
        <div
          className="max-w-2xl space-y-5 sm:space-y-6 lg:max-w-[36rem] xl:max-w-[42rem]"
          aria-live={paused ? 'polite' : 'off'}
        >
          <p className="inline-flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/95">
            <span aria-hidden="true" className="h-px w-7 bg-amber-200/70" />
            {eyebrow}
          </p>

          <h1 className="font-display text-[2.35rem] font-medium leading-[1.04] tracking-tight text-white [text-wrap:balance] sm:text-5xl lg:text-[3.4rem] xl:text-[4rem]">
            {title}
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-stone-200/90 sm:text-[15px] lg:text-[17px]">
            <RichText html={body} />
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onSelectCategory(activeSlide.categorySlug)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap bg-amber-200 px-7 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink shadow-lg shadow-stone-950/30 transition-colors hover:bg-amber-100"
            >
              {cta}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onTrackOrder}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border border-white/35 px-7 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white backdrop-blur transition-colors hover:border-white hover:bg-white/10"
            >
              {dict.actions.trackOrderBtn}
            </button>
          </div>
        </div>

        {/* Trust strip + carousel controls */}
        <div className="mt-10 flex flex-col gap-4 border-t border-white/15 pt-5 sm:mt-12 sm:flex-row sm:items-center sm:justify-between">
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] sm:text-xs text-stone-200">
            {trustItems.map((item) => (
              <li key={item.label} className="inline-flex items-center gap-1.5">
                <item.icon className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label={
                locale === 'bn' ? 'ব্যানার স্লাইড নির্বাচন করুন' : 'Choose hero slide'
              }
            >
              {slides.map((slide, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`${idx + 1}. ${locale === 'bn' ? slide.titleBn : slide.titleEn}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      isSelected
                        ? 'w-7 bg-amber-300'
                        : 'w-2.5 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                );
              })}
            </div>

            <span className="text-[11px] font-mono text-stone-300 tabular-nums ml-1">
              {formatCount(activeIndex + 1).padStart(2, '0')} /{' '}
              {formatCount(totalSlides).padStart(2, '0')}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? dict.storefront.heroPlay : dict.storefront.heroPause}
                className="p-1.5 text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-full transition-colors cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={goPrev}
                aria-label={dict.storefront.heroPrev}
                className="p-1.5 text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-full transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label={dict.storefront.heroNext}
                className="p-1.5 text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-full transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
