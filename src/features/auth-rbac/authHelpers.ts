/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { normalizeBdPhone } from '../checkout/checkoutHelpers';

export const DEMO_OTP_CODE = '123456';
export const DEMO_CUSTOMER_PHONE = '01711998877';
export const DEMO_CUSTOMER_EMAIL = 'customer@alpona.bd';

export type SupportPageSlug =
  | 'contact'
  | 'faq'
  | 'returns'
  | 'shipping'
  | 'privacy'
  | 'terms';

export const SUPPORT_PAGE_SLUGS: ReadonlyArray<SupportPageSlug> = [
  'contact',
  'faq',
  'returns',
  'shipping',
  'privacy',
  'terms',
];

export type ResolvedAppRoute =
  | 'shop'
  | 'product'
  | 'wishlist'
  | 'checkout'
  | 'track'
  | 'backoffice'
  | 'auth'
  | 'support'
  | 'not-found';

export interface ParsedLocationState {
  route: ResolvedAppRoute;
  productSlug: string | null;
  color: string | null;
  size: string | null;
  supportPage: SupportPageSlug | null;
  backofficeTab: string | null;
}

export function isValidBdMobile(raw: string): boolean {
  const cleaned = normalizeBdPhone(raw);
  return /^01[3-9]\d{8}$/.test(cleaned);
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(raw.trim());
}

export function formatPhoneMasked(raw: string): string {
  const cleaned = normalizeBdPhone(raw);
  if (cleaned.length < 7) return cleaned;
  return `${cleaned.slice(0, 3)}••••${cleaned.slice(-4)}`;
}

export function isSupportPageSlug(value: string | null | undefined): value is SupportPageSlug {
  if (!value) return false;
  return (SUPPORT_PAGE_SLUGS as ReadonlyArray<string>).includes(value);
}

export type OAuthProviderId = 'google' | 'facebook';

export interface OAuthCallbackInfo {
  provider: OAuthProviderId;
  code: string | null;
  errorCode: string | null;
  cleanSearch: string;
  cleanHash: string;
  cleanUrl: string;
}

/**
 * Facebook appends the legacy `#_=_` fragment to redirect URIs. Browsers carry
 * that fragment through 307/302 redirects, so it can land on the SPA root.
 * Only strip fragments made purely of `_` / `=`; real section anchors stay.
 */
export function isLegacyOAuthHash(hash: string): boolean {
  if (!hash || hash === '#') return false;
  return /^#[_=]+$/.test(hash.trim());
}

export function stripLegacyOAuthHash(hash: string): string {
  return isLegacyOAuthHash(hash) ? '' : hash;
}

/**
 * Reads the one-time OAuth callback params (`google_code` / `google_error` /
 * `facebook_code` / `facebook_error`), removes them from the query string and
 * drops the legacy Facebook fragment, returning the clean URL to replaceState.
 * Returns null when the location carries no OAuth callback params.
 */
export function extractOAuthCallback(
  pathname: string,
  search: string,
  hash: string,
): OAuthCallbackInfo | null {
  const params = new URLSearchParams(search);
  const provider: OAuthProviderId | null =
    params.has('google_code') || params.has('google_error')
      ? 'google'
      : params.has('facebook_code') || params.has('facebook_error')
        ? 'facebook'
        : null;
  if (!provider) return null;
  const code = params.get(`${provider}_code`);
  const errorCode = params.get(`${provider}_error`);
  params.delete('google_code');
  params.delete('google_error');
  params.delete('facebook_code');
  params.delete('facebook_error');
  const cleanSearch = params.toString();
  const cleanHash = stripLegacyOAuthHash(hash);
  const cleanUrl = `${pathname}${cleanSearch ? `?${cleanSearch}` : ''}${cleanHash}`;
  return { provider, code, errorCode, cleanSearch, cleanHash, cleanUrl };
}

export function parseLocationToRoute(pathname: string, search: string): ParsedLocationState {
  const params = new URLSearchParams(search);
  const productSlug = params.get('product');
  const pageParam = params.get('page');
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';

  if (normalizedPath.startsWith('/products/')) {
    const pathSlug = decodeURIComponent(normalizedPath.slice('/products/'.length));
    if (pathSlug && pathSlug !== 'undefined') {
      return {
        route: 'product',
        productSlug: pathSlug,
        color: params.get('color'),
        size: params.get('size'),
        supportPage: null,
      backofficeTab: null,
      };
    }
    return {
      route: 'not-found',
      productSlug: null,
      color: null,
      size: null,
      supportPage: null,
      backofficeTab: null,
    };
  }

  if (productSlug && productSlug !== 'undefined') {
    return {
      route: 'product',
      productSlug,
      color: params.get('color'),
      size: params.get('size'),
      supportPage: null,
      backofficeTab: null,
    };
  }

  if (pageParam !== null) {
    if (isSupportPageSlug(pageParam)) {
      return {
        route: 'support',
        productSlug: null,
        color: null,
        size: null,
        supportPage: pageParam,
      backofficeTab: null,
      };
    }
    return {
      route: 'not-found',
      productSlug: null,
      color: null,
      size: null,
      supportPage: null,
      backofficeTab: null,
    };
  }

  if (normalizedPath === '/' || normalizedPath === '/index.html') {
    return {
      route: 'shop',
      productSlug: null,
      color: null,
      size: null,
      supportPage: null,
      backofficeTab: null,
    };
  }

  const pathMatch = normalizedPath.slice(1);
  if (isSupportPageSlug(pathMatch)) {
    return {
      route: 'support',
      productSlug: null,
      color: null,
      size: null,
      supportPage: pathMatch,
      backofficeTab: null,
    };
  }

  const normalizedTopLevel = pathMatch === 'track-order' ? 'track' : pathMatch;
  if (normalizedPath.startsWith('/backoffice')) {
    const sub = normalizedPath.slice('/backoffice'.length).replace(/^\/+/, '');
    return {
      route: 'backoffice',
      productSlug: null,
      color: null,
      size: null,
      supportPage: null,
      backofficeTab: sub || null,
    };
  }
  if (
    normalizedTopLevel === 'wishlist' ||
    normalizedTopLevel === 'checkout' ||
    normalizedTopLevel === 'track' ||
    normalizedTopLevel === 'auth' ||
    normalizedTopLevel === 'backoffice'
  ) {
    return {
      route: normalizedTopLevel,
      productSlug: null,
      color: null,
      size: null,
      supportPage: null,
      backofficeTab: null,
    };
  }

  return {
    route: 'not-found',
    productSlug: null,
    color: null,
    size: null,
    supportPage: null,
    backofficeTab: null,
  };
}
