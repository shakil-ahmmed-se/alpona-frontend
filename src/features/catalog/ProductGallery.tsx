/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { stepGalleryIndex, type ProductGallerySlide } from './productGalleryHelpers';

interface ProductGalleryProps {
  productName: string;
  slides: ReadonlyArray<ProductGallerySlide>;
  activeIndex: number;
  onChangeIndex: (idx: number) => void;
  colorName?: string | null;
  colorHex?: string | null;
}

export function ProductGallery({
  productName,
  slides,
  activeIndex,
  onChangeIndex,
  colorName,
  colorHex,
}: ProductGalleryProps) {
  const { dict } = useI18n();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [hoverOrigin, setHoverOrigin] = useState<{ x: number; y: number } | null>(null);
  const [lightboxOrigin, setLightboxOrigin] = useState<{ x: number; y: number }>({
    x: 50,
    y: 50,
  });

  const safeIndex = activeIndex >= 0 && activeIndex < slides.length ? activeIndex : 0;
  const activeSlide = slides[safeIndex];

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    setLightboxZoomed(false);
  }, []);

  useEscapeKey(lightboxOpen, closeLightbox);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setLightboxZoomed(false);
        onChangeIndex(stepGalleryIndex(safeIndex, 1, slides.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxZoomed(false);
        onChangeIndex(stepGalleryIndex(safeIndex, -1, slides.length));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, safeIndex, slides.length, onChangeIndex]);

  if (!activeSlide) return null;

  const getSlideLabel = (slide: ProductGallerySlide): string =>
    dict.pdp[slide.labelKey];

  const activeCaption = colorName
    ? `${colorName} · ${getSlideLabel(activeSlide)}`
    : getSlideLabel(activeSlide);

  const handleMainMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    setHoverOrigin({ x, y });
  };

  const handleLightboxMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!lightboxZoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    setLightboxOrigin({ x, y });
  };

  return (
    <div className="space-y-3">
      <div
        className="group relative aspect-[4/3] bg-stone-100 border border-stone-200 rounded-xl overflow-hidden cursor-zoom-in"
        onMouseMove={handleMainMouseMove}
        onMouseLeave={() => setHoverOrigin(null)}
        onClick={() => {
          setLightboxOpen(true);
          setLightboxZoomed(false);
        }}
        role="button"
        tabIndex={0}
        aria-label={`${dict.pdp.openZoom} — ${activeCaption}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setLightboxOpen(true);
            setLightboxZoomed(false);
          }
        }}
      >
        <div
          className="w-full h-full transition-transform duration-200 ease-out"
          style={
            hoverOrigin
              ? {
                  transform: 'scale(1.85)',
                  transformOrigin: `${hoverOrigin.x}% ${hoverOrigin.y}%`,
                }
              : undefined
          }
        >
          <ProductImageFrame
            src={activeSlide.url}
            alt={`${productName} — ${activeCaption}`}
            colorHex={colorHex ?? undefined}
            className={activeSlide.imageClassName}
          />
        </div>

        <button
          type="button"
          aria-label={dict.pdp.prevSlide}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(stepGalleryIndex(safeIndex, -1, slides.length));
          }}
          className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white border border-stone-200 text-stone-800 shadow-sm opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label={dict.pdp.nextSlide}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(stepGalleryIndex(safeIndex, 1, slides.length));
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white border border-stone-200 text-stone-800 shadow-sm opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur border border-stone-200 rounded-lg px-3 py-1.5 flex items-center gap-2 pointer-events-none">
          {colorHex && (
            <span
              className="w-3.5 h-3.5 rounded-full border border-stone-300 shrink-0"
              style={{ backgroundColor: colorHex }}
            />
          )}
          <span
            className="text-xs font-medium text-stone-900"
            data-testid="gallery-color-label"
          >
            {activeCaption}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(true);
            setLightboxZoomed(false);
          }}
          aria-label={dict.pdp.openZoom}
          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-white/95 hover:bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-800 shadow-sm cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{dict.pdp.zoomHint}</span>
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2.5" role="group" aria-label={dict.pdp.galleryThumbnailsLabel}>
        {slides.map((slide, idx) => {
          const isActive = idx === safeIndex;
          const label = getSlideLabel(slide);
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => onChangeIndex(idx)}
              aria-pressed={isActive}
              className={`group/thumb relative aspect-[4/3] rounded-lg overflow-hidden border text-left cursor-pointer transition-all ${
                isActive
                  ? 'border-teal-700 ring-2 ring-teal-700/20'
                  : 'border-stone-200 hover:border-stone-400'
              }`}
            >
              <ProductImageFrame
                src={slide.url}
                alt={`${productName} — ${label}`}
                colorHex={colorHex ?? undefined}
                className={slide.imageClassName}
              />
              <span className="absolute inset-x-0 bottom-0 bg-stone-900/65 text-white px-1.5 py-1 text-[10px] font-medium truncate">
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {lightboxOpen && (
        <div
          id="product-gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${productName} — ${dict.pdp.openZoom}`}
          className="fixed inset-0 z-50 bg-stone-950/95 flex flex-col p-4 sm:p-6"
          onClick={closeLightbox}
        >
          <div
            className="flex items-center justify-between gap-4 pb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{productName}</p>
              <p className="text-xs text-stone-300 truncate">{activeCaption}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
              >
                {lightboxZoomed ? (
                  <>
                    <ZoomOut className="w-4 h-4" />
                    <span>{dict.pdp.zoomReset}</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-4 h-4" />
                    <span>{dict.pdp.zoomIn}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label={dict.pdp.closeZoom}
                className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label={dict.pdp.prevSlide}
              onClick={() => {
                setLightboxZoomed(false);
                onChangeIndex(stepGalleryIndex(safeIndex, -1, slides.length));
              }}
              className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div
              className={`relative max-w-4xl w-full h-full max-h-[70vh] rounded-xl overflow-hidden bg-stone-900 ${
                lightboxZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
              onClick={() => setLightboxZoomed((z) => !z)}
              onMouseMove={handleLightboxMouseMove}
            >
              <div
                className="w-full h-full transition-transform duration-200 ease-out"
                style={
                  lightboxZoomed
                    ? {
                        transform: 'scale(2)',
                        transformOrigin: `${lightboxOrigin.x}% ${lightboxOrigin.y}%`,
                      }
                    : undefined
                }
              >
                <ProductImageFrame
                  src={activeSlide.url}
                  alt={`${productName} — ${activeCaption}`}
                  colorHex={colorHex ?? undefined}
                  className={
                    activeSlide.kind === 'on_person'
                      ? 'object-contain object-center bg-stone-950'
                      : 'object-contain object-center bg-stone-950'
                  }
                />
              </div>
            </div>

            <button
              type="button"
              aria-label={dict.pdp.nextSlide}
              onClick={() => {
                setLightboxZoomed(false);
                onChangeIndex(stepGalleryIndex(safeIndex, 1, slides.length));
              }}
              className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div
            className="flex items-center justify-center gap-2.5 pt-4 overflow-x-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => {
                  setLightboxZoomed(false);
                  onChangeIndex(idx);
                }}
                aria-pressed={idx === safeIndex}
                className={`relative w-20 aspect-[4/3] rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                  idx === safeIndex
                    ? 'border-teal-400'
                    : 'border-white/25 opacity-75 hover:opacity-100'
                }`}
              >
                <ProductImageFrame
                  src={slide.url}
                  alt={getSlideLabel(slide)}
                  className={slide.imageClassName}
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
