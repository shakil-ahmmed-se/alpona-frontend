/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const SOCIAL_TEMPLATE_VARIABLES = ['customerName', 'agentName', 'storeName'] as const;

export type SocialTemplateVariable = (typeof SOCIAL_TEMPLATE_VARIABLES)[number];

export const SOCIAL_TEMPLATE_VARIABLE_DEFAULTS: Record<SocialTemplateVariable, string> = {
  customerName: 'there',
  agentName: 'Alpona team',
  storeName: 'Alpona',
};

export interface SocialTemplateContext {
  customerName?: string | null;
  agentName?: string | null;
  storeName?: string | null;
}

/** Friendly labels for the variable picker chips in the templates dialog. */
export const SOCIAL_TEMPLATE_VARIABLE_LABELS: Record<SocialTemplateVariable, string> = {
  customerName: '{{customerName}}',
  agentName: '{{agentName}}',
  storeName: '{{storeName}}',
};

const VARIABLE_ALIASES: Record<string, SocialTemplateVariable> = {
  customername: 'customerName',
  customer_name: 'customerName',
  customer: 'customerName',
  name: 'customerName',
  agentname: 'agentName',
  agent_name: 'agentName',
  agent: 'agentName',
  staff: 'agentName',
  storename: 'storeName',
  store_name: 'storeName',
  store: 'storeName',
};

/**
 * Replaces `{{customerName}}`, `{{agentName}}` and `{{storeName}}` tokens in a
 * canned reply. Tokens are case-insensitive and tolerate inner whitespace;
 * unknown tokens are left untouched so staff can see and fix typos.
 */
export function resolveSocialTemplate(body: string, context: SocialTemplateContext = {}): string {
  return body.replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (match, rawName: string) => {
    const key = VARIABLE_ALIASES[rawName.toLowerCase()];
    if (!key) return match;
    const value = context[key];
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed || SOCIAL_TEMPLATE_VARIABLE_DEFAULTS[key];
  });
}

/** True when a template body still contains one or more variables to preview. */
export function hasSocialTemplateVariables(body: string): boolean {
  return /\{\{\s*[a-zA-Z_]+\s*\}\}/.test(body);
}
