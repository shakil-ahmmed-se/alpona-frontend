/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeliveryZone, Poisha } from '../../shared/types/domain';

export interface FreeDeliveryProgress {
  hasThreshold: boolean;
  unlocked: boolean;
  remainingPoisha: Poisha;
  thresholdPoisha: Poisha;
  progressPercent: number;
}

export function computeFreeDeliveryProgress(
  subtotalPoisha: Poisha,
  zone: Pick<DeliveryZone, 'feePoisha' | 'freeAbovePoisha'> | null | undefined,
): FreeDeliveryProgress {
  if (!zone || zone.feePoisha === 0 || zone.freeAbovePoisha === null || zone.freeAbovePoisha <= 0) {
    return {
      hasThreshold: false,
      unlocked: zone?.feePoisha === 0,
      remainingPoisha: 0,
      thresholdPoisha: 0,
      progressPercent: 100,
    };
  }

  const thresholdPoisha = zone.freeAbovePoisha;
  const safeSubtotal = Math.max(0, subtotalPoisha);
  const remainingPoisha = Math.max(0, thresholdPoisha - safeSubtotal);
  const unlocked = remainingPoisha === 0;
  const progressPercent = Math.min(
    100,
    Math.round((safeSubtotal / thresholdPoisha) * 100),
  );

  return {
    hasThreshold: true,
    unlocked,
    remainingPoisha,
    thresholdPoisha,
    progressPercent,
  };
}
