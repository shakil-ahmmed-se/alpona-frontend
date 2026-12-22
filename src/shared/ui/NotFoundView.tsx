/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Compass } from 'lucide-react';
import { useI18n } from '../../app/i18n';

interface NotFoundViewProps {
  onBackToShop: () => void;
  onTrackOrder: () => void;
  onOpenFaq: () => void;
}

export function NotFoundView({ onBackToShop, onTrackOrder, onOpenFaq }: NotFoundViewProps) {
  const { dict } = useI18n();

  return (
    <section className="max-w-lg mx-auto my-12 bg-white border border-stone-200 rounded-xl p-8 sm:p-10 text-center space-y-4">
      <div className="w-12 h-12 rounded-xl bg-stone-100 text-teal-700 flex items-center justify-center mx-auto">
        <Compass className="w-6 h-6" />
      </div>
      <p className="text-xs font-mono font-semibold tracking-wider text-teal-700">
        {dict.notFound.code}
      </p>
      <h1 className="text-2xl font-semibold text-stone-900">{dict.notFound.title}</h1>
      <p className="text-sm text-stone-600 leading-relaxed">{dict.notFound.body}</p>
      <div className="pt-3 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onBackToShop}
          className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
        >
          {dict.notFound.backToShop}
        </button>
        <button
          type="button"
          onClick={onTrackOrder}
          className="px-4 py-2 text-sm font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer"
        >
          {dict.notFound.trackOrder}
        </button>
        <button
          type="button"
          onClick={onOpenFaq}
          className="px-4 py-2 text-sm font-medium text-stone-700 hover:text-teal-700 transition-colors cursor-pointer"
        >
          {dict.notFound.helpCenter}
        </button>
      </div>
    </section>
  );
}
