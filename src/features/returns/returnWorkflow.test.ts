/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACTIVE_RETURN_STATUSES,
  allowedNextReturnStatuses,
  isReturnTransitionAllowed,
  isTerminalReturnStatus,
} from './returnWorkflow';

describe('returnWorkflow', () => {
  it('allows the standard return path and blocks type-specific paths', () => {
    assert.equal(isReturnTransitionAllowed('RETURN', 'REQUESTED', 'APPROVED'), true);
    assert.equal(isReturnTransitionAllowed('RETURN', 'RECEIVED', 'REFUND_PENDING'), true);
    assert.equal(isReturnTransitionAllowed('RETURN', 'REFUND_PENDING', 'REFUNDED'), true);
    assert.equal(isReturnTransitionAllowed('EXCHANGE', 'APPROVED', 'EXCHANGE_PENDING'), true);
    assert.equal(isReturnTransitionAllowed('EXCHANGE', 'EXCHANGE_PENDING', 'EXCHANGED'), true);
    assert.equal(isReturnTransitionAllowed('EXCHANGE', 'APPROVED', 'REFUND_PENDING'), false);
    assert.equal(isReturnTransitionAllowed('RETURN', 'APPROVED', 'EXCHANGE_PENDING'), false);
  });

  it('rejects skipping workflow steps and leaving terminal states', () => {
    assert.equal(isReturnTransitionAllowed('RETURN', 'REQUESTED', 'REFUNDED'), false);
    assert.equal(isReturnTransitionAllowed('RETURN', 'REJECTED', 'APPROVED'), false);
    assert.equal(isReturnTransitionAllowed('RETURN', 'CANCELLED', 'REQUESTED'), false);
    assert.equal(isReturnTransitionAllowed('EXCHANGE', 'EXCHANGED', 'CANCELLED'), false);
  });

  it('lists only valid forward transitions for staff selects', () => {
    assert.deepEqual(allowedNextReturnStatuses('RETURN', 'APPROVED'), [
      'PICKUP_SCHEDULED',
      'RECEIVED',
      'REFUND_PENDING',
      'CANCELLED',
    ]);
    assert.deepEqual(allowedNextReturnStatuses('EXCHANGE', 'APPROVED'), [
      'PICKUP_SCHEDULED',
      'RECEIVED',
      'EXCHANGE_PENDING',
      'CANCELLED',
    ]);
    assert.deepEqual(allowedNextReturnStatuses('RETURN', 'REFUNDED'), []);
  });

  it('identifies terminal states and active duplicate statuses', () => {
    assert.equal(isTerminalReturnStatus('REFUNDED'), true);
    assert.equal(isTerminalReturnStatus('EXCHANGED'), true);
    assert.equal(isTerminalReturnStatus('REJECTED'), true);
    assert.equal(isTerminalReturnStatus('RECEIVED'), false);
    assert.ok(ACTIVE_RETURN_STATUSES.includes('REQUESTED'));
    assert.ok(!ACTIVE_RETURN_STATUSES.includes('CANCELLED'));
    assert.ok(!ACTIVE_RETURN_STATUSES.includes('REFUNDED'));
  });
});
