/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Facebook, HelpCircle, MessageCircle, Package, Phone, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { useEscapeKey } from '../../shared/hooks/useEscapeKey';
import type { SupportPageSlug } from '../auth-rbac/authHelpers';
import { SUPPORT_CHANNELS } from './trustContent';

interface FloatingSupportWidgetProps {
  liftForMobileBar?: boolean;
  onOpenSupportPage: (page: SupportPageSlug) => void;
  onTrackOrder: () => void;
}

export function FloatingSupportWidget({
  liftForMobileBar = false,
  onOpenSupportPage,
  onTrackOrder,
}: FloatingSupportWidgetProps) {
  const { locale, dict } = useI18n();
  const [open, setOpen] = useState(false);

  useEscapeKey(open, () => setOpen(false));

  const whatsappHref = `https://wa.me/${SUPPORT_CHANNELS.whatsappDigits}?text=${encodeURIComponent(
    locale === 'bn'
      ? 'হ্যালো আলপনা, আমার অর্ডার বা সাইজ সম্পর্কে সহায়তা চাই।'
      : 'Hello Alpona, I need help with sizing or my order.',
  )}`;
  const messengerHref = `https://m.me/${SUPPORT_CHANNELS.messengerUsername}`;

  const positionClass = liftForMobileBar
    ? 'bottom-20 sm:bottom-5 right-4 sm:right-5'
    : 'bottom-4 right-4 sm:bottom-5 sm:right-5';

  return (
    <div className={`fixed ${positionClass} z-40 print:hidden flex flex-col items-end gap-2.5`}>
      {open && (
        <div
          role="dialog"
          aria-label={dict.trust.directSupportHeading}
          className="w-72 bg-white border border-stone-200 rounded-xl shadow-lg p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-stone-900">
                {dict.trust.directSupportHeading}
              </p>
              <p className="text-[11px] text-stone-500">
                {locale === 'bn' ? SUPPORT_CHANNELS.hoursBn : SUPPORT_CHANNELS.hoursEn}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={dict.trust.floatingClose}
              className="p-1 text-stone-500 hover:text-stone-900 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-medium transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>{dict.trust.whatsappCta}</span>
            </a>

            <a
              href={messengerHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] text-white font-medium transition-colors"
            >
              <Facebook className="w-4 h-4 shrink-0" />
              <span>{locale === 'bn' ? 'মেসেঞ্জারে চ্যাট করুন' : 'Chat on Messenger'}</span>
            </a>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSupportPage('contact');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer text-left"
            >
              <Phone className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{dict.trust.quickContact}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSupportPage('faq');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer text-left"
            >
              <HelpCircle className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{dict.trust.quickFaq}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onTrackOrder();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer text-left"
            >
              <Package className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{dict.trust.quickTrack}</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? dict.trust.floatingClose : dict.trust.floatingSupport}
        className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium shadow-lg transition-colors cursor-pointer"
      >
        {open ? <X className="w-4 h-4" /> : <MessageCircle className="w-4 h-4 text-teal-300" />}
        <span className="hidden sm:inline">{dict.trust.floatingSupport}</span>
      </button>
    </div>
  );
}
