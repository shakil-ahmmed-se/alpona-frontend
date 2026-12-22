/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatPhoneMasked,
  isValidBdMobile,
  isValidOtpCode,
  parseLocationToRoute,
} from './authHelpers';

describe('authHelpers', () => {
  it('validates normalized Bangladesh mobile numbers', () => {
    assert.equal(isValidBdMobile('01711998877'), true);
    assert.equal(isValidBdMobile('+8801711-998877'), true);
    assert.equal(isValidBdMobile('01111998877'), false);
    assert.equal(isValidBdMobile('01711'), false);
  });

  it('validates 6-digit OTP codes', () => {
    assert.equal(isValidOtpCode('123456'), true);
    assert.equal(isValidOtpCode(' 654321 '), true);
    assert.equal(isValidOtpCode('12345'), false);
    assert.equal(isValidOtpCode('12ab56'), false);
  });

  it('masks mobile numbers cleanly for OTP confirmation UI', () => {
    assert.equal(formatPhoneMasked('+8801711-998877'), '017••••8877');
    assert.equal(formatPhoneMasked('01711'), '01711');
  });

  it('resolves root, product, trust pages, known paths, and 404 routes accurately', () => {
    assert.equal(parseLocationToRoute('/', '').route, 'shop');
    assert.deepEqual(
      parseLocationToRoute('/', '?product=silk-panjabi&color=Navy&size=L'),
      {
        route: 'product',
        productSlug: 'silk-panjabi',
        color: 'Navy',
        size: 'L',
        supportPage: null,
      },
    );
    assert.equal(parseLocationToRoute('/', '?page=returns').route, 'support');
    assert.equal(parseLocationToRoute('/', '?page=returns').supportPage, 'returns');
    assert.equal(parseLocationToRoute('/faq', '').route, 'support');
    assert.equal(parseLocationToRoute('/faq', '').supportPage, 'faq');
    assert.equal(parseLocationToRoute('/wishlist', '').route, 'wishlist');
    assert.equal(parseLocationToRoute('/', '?page=unknown-policy').route, 'not-found');
    assert.equal(parseLocationToRoute('/no-such-page', '').route, 'not-found');
  });
});
