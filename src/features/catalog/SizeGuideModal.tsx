/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Ruler, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';

interface SizeGuideModalProps {
  open: boolean;
  onClose: () => void;
  defaultTab?: 'tops' | 'bottoms' | 'kids';
}

interface SizeRow {
  size: string;
  chestCm: number;
  lengthCm: number;
  shoulderCm: number;
}

const TOPS_ROWS: SizeRow[] = [
  { size: 'S', chestCm: 96, lengthCm: 99, shoulderCm: 43 },
  { size: 'M', chestCm: 102, lengthCm: 102, shoulderCm: 45 },
  { size: 'L', chestCm: 108, lengthCm: 105, shoulderCm: 47 },
  { size: 'XL', chestCm: 114, lengthCm: 108, shoulderCm: 49 },
];

const BOTTOMS_ROWS = [
  { size: '30', waistCm: 76, hipCm: 96, inseamCm: 79 },
  { size: '32', waistCm: 81, hipCm: 101, inseamCm: 80 },
  { size: '34', waistCm: 86, hipCm: 106, inseamCm: 81 },
  { size: '36', waistCm: 91, hipCm: 111, inseamCm: 82 },
];

const KIDS_ROWS = [
  { size: '2Y', chestCm: 56, lengthCm: 44, heightRangeCm: '88–94' },
  { size: '4Y', chestCm: 61, lengthCm: 49, heightRangeCm: '100–106' },
  { size: '6Y', chestCm: 66, lengthCm: 54, heightRangeCm: '112–118' },
  { size: '8Y', chestCm: 71, lengthCm: 59, heightRangeCm: '124–130' },
];

function formatMeasure(cm: number, unit: 'cm' | 'in'): string {
  if (unit === 'cm') return `${cm} cm`;
  return `${(cm / 2.54).toFixed(1)} in`;
}

export function SizeGuideModal({
  open,
  onClose,
  defaultTab = 'tops',
}: SizeGuideModalProps) {
  const { locale, dict } = useI18n();
  const [unit, setUnit] = useState<'cm' | 'in'>('in');
  const [tab, setTab] = useState<'tops' | 'bottoms' | 'kids'>(defaultTab);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-stone-200 rounded-xl max-w-xl w-full p-6 space-y-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="flex items-start gap-2.5">
            <Ruler className="w-5 h-5 text-teal-700 mt-0.5 shrink-0" />
            <div>
              <h2 id="size-guide-title" className="text-lg font-semibold text-stone-900">
                {dict.pdp.sizeGuideTitle}
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">{dict.pdp.sizeGuideSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close size guide"
            className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('tops')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                tab === 'tops' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              {locale === 'bn' ? 'পাঞ্জাবি / কুর্তি / শার্ট' : 'Panjabi / Kurti / Shirt'}
            </button>
            <button
              type="button"
              onClick={() => setTab('bottoms')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                tab === 'bottoms' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              {locale === 'bn' ? 'জিন্স ও চিনো' : 'Jeans & Chinos'}
            </button>
            <button
              type="button"
              onClick={() => setTab('kids')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                tab === 'kids' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              {locale === 'bn' ? 'শিশু (২–৮ বছর)' : 'Kids (2Y–8Y)'}
            </button>
          </div>

          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setUnit('in')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                unit === 'in' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              {dict.pdp.unitIn}
            </button>
            <button
              type="button"
              onClick={() => setUnit('cm')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                unit === 'cm' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              {dict.pdp.unitCm}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-stone-200 rounded-lg">
          {tab === 'tops' && (
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Size</th>
                  <th className="py-2.5 px-3 font-medium">Chest</th>
                  <th className="py-2.5 px-3 font-medium">Length</th>
                  <th className="py-2.5 px-3 font-medium">Shoulder</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {TOPS_ROWS.map((r) => (
                  <tr key={r.size}>
                    <td className="py-2.5 px-3 font-semibold text-stone-900">{r.size}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.chestCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.lengthCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.shoulderCm, unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'bottoms' && (
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Size</th>
                  <th className="py-2.5 px-3 font-medium">Waist</th>
                  <th className="py-2.5 px-3 font-medium">Hip</th>
                  <th className="py-2.5 px-3 font-medium">Inseam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {BOTTOMS_ROWS.map((r) => (
                  <tr key={r.size}>
                    <td className="py-2.5 px-3 font-semibold text-stone-900">{r.size}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.waistCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.hipCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.inseamCm, unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'kids' && (
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Age / Size</th>
                  <th className="py-2.5 px-3 font-medium">Chest</th>
                  <th className="py-2.5 px-3 font-medium">Garment Length</th>
                  <th className="py-2.5 px-3 font-medium">Child Height</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {KIDS_ROWS.map((r) => (
                  <tr key={r.size}>
                    <td className="py-2.5 px-3 font-semibold text-stone-900">{r.size}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.chestCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{formatMeasure(r.lengthCm, unit)}</td>
                    <td className="py-2.5 px-3 text-stone-700">{r.heightRangeCm} cm</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="text-xs text-stone-500">
          {locale === 'bn'
            ? 'হাতে বোনা তাঁতের কাপড়ে ±০.৫ ইঞ্চি স্বাভাবিক তারতম্য থাকতে পারে।'
            : 'Handloom and natural cotton weaves allow a ±0.5 inch garment tolerance.'}
        </p>
      </div>
    </div>
  );
}
