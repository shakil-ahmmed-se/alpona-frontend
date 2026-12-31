/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';

/**
 * Renders trusted HTML content (e.g. CMS/banner body with <br>, <strong>, <em>).
 *
 * Basic XSS hardening: strips <script>..</script>, inline event handlers
 * (onClick/onLoad/...), and javascript: URLs before injecting via
 * dangerouslySetInnerHTML. Intended for admin-entered CMS content, not raw
 * user-generated input without further review.
 */
export function RichText({ html }: { html?: string | null }) {
  const safe = useMemo(() => {
    if (!html) return { __html: '' };
    let out = String(html);
    out = out.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    out = out.replace(/\s(on\w+)\s*=\s*("[^"]*"|'[^']*'|[^>\s]+)/gi, '');
    out = out.replace(/href\s*=\s*["']?javascript:["']?/gi, 'href="#"');
    return { __html: out };
  }, [html]);
  return <span dangerouslySetInnerHTML={safe} />;
}
