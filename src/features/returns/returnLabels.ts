/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Locale, ReturnRequestStatus, ReturnRequestType } from '../../shared/types/domain';

const STATUS_LABELS: Record<ReturnRequestStatus, { en: string; bn: string }> = {
  REQUESTED: { en: 'Requested', bn: 'অনুরোধকৃত' },
  UNDER_REVIEW: { en: 'Under review', bn: 'পর্যালোচনাধীন' },
  APPROVED: { en: 'Approved', bn: 'অনুমোদিত' },
  REJECTED: { en: 'Rejected', bn: 'প্রত্যাখ্যাত' },
  PICKUP_SCHEDULED: { en: 'Pickup scheduled', bn: 'পিকআপ নির্ধারিত' },
  RECEIVED: { en: 'Received', bn: 'গ্রহণকৃত' },
  REFUND_PENDING: { en: 'Refund pending', bn: 'রিফান্ড অপেক্ষমাণ' },
  REFUNDED: { en: 'Refunded', bn: 'রিফান্ড সম্পন্ন' },
  EXCHANGE_PENDING: { en: 'Exchange pending', bn: 'এক্সচেঞ্জ অপেক্ষমাণ' },
  EXCHANGED: { en: 'Exchanged', bn: 'এক্সচেঞ্জ সম্পন্ন' },
  CANCELLED: { en: 'Cancelled', bn: 'বাতিল' },
};

const TYPE_LABELS: Record<ReturnRequestType, { en: string; bn: string }> = {
  RETURN: { en: 'Return', bn: 'রিটার্ন' },
  EXCHANGE: { en: 'Exchange', bn: 'এক্সচেঞ্জ' },
};

export function getReturnStatusLabel(status: ReturnRequestStatus, locale: Locale): string {
  const label = STATUS_LABELS[status];
  if (!label) return status;
  return locale === 'bn' ? label.bn : label.en;
}

export function getReturnTypeLabel(type: ReturnRequestType, locale: Locale): string {
  const label = TYPE_LABELS[type];
  if (!label) return type;
  return locale === 'bn' ? label.bn : label.en;
}
