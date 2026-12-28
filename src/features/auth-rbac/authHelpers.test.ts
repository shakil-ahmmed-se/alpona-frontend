/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractOAuthCallback,
  formatPhoneMasked,
  isLegacyOAuthHash,
  isValidBdMobile,
  isValidOtpCode,
  parseLocationToRoute,
  stripLegacyOAuthHash,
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
        backofficeTab: null,
      },
    );
    assert.equal(parseLocationToRoute('/', '?page=returns').route, 'support');
    assert.equal(parseLocationToRoute('/', '?page=returns').supportPage, 'returns');
    assert.equal(parseLocationToRoute('/faq', '').route, 'support');
    assert.equal(parseLocationToRoute('/faq', '').supportPage, 'faq');
    assert.equal(parseLocationToRoute('/wishlist', '').route, 'wishlist');
    assert.equal(parseLocationToRoute('/', '?page=unknown-policy').route, 'not-found');
    assert.equal(parseLocationToRoute('/no-such-page', '').route, 'not-found');
    assert.equal(parseLocationToRoute('/backoffice/audit-log', '').backofficeTab, 'audit-log');
  });

  it('detects and strips the legacy Facebook #_=_ fragment without touching real anchors', () => {
    assert.equal(isLegacyOAuthHash('#_=_'), true);
    assert.equal(isLegacyOAuthHash('#='), true);
    assert.equal(isLegacyOAuthHash('#___'), true);
    assert.equal(isLegacyOAuthHash(''), false);
    assert.equal(isLegacyOAuthHash('#'), false);
    assert.equal(isLegacyOAuthHash('#faq'), false);
    assert.equal(isLegacyOAuthHash('#_=_section'), false);
    assert.equal(stripLegacyOAuthHash('#_=_'), '');
    assert.equal(stripLegacyOAuthHash('#faq'), '#faq');
  });

  it('extracts OAuth callback params and produces a clean URL', () => {
    const fb = extractOAuthCallback('/auth', '?facebook_code=abc123&utm=meta', '#_=_');
    assert.equal(fb?.provider, 'facebook');
    assert.equal(fb?.code, 'abc123');
    assert.equal(fb?.errorCode, null);
    assert.equal(fb?.cleanSearch, 'utm=meta');
    assert.equal(fb?.cleanHash, '');
    assert.equal(fb?.cleanUrl, '/auth?utm=meta');

    const googleError = extractOAuthCallback('/auth', '?google_error=access_denied', '');
    assert.equal(googleError?.provider, 'google');
    assert.equal(googleError?.code, null);
    assert.equal(googleError?.errorCode, 'access_denied');
    assert.equal(googleError?.cleanUrl, '/auth');

    assert.equal(extractOAuthCallback('/', '', '#_=_'), null);
    assert.equal(extractOAuthCallback('/checkout', '?payment=fail', ''), null);
  });
});
