/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Builds the prefilled WhatsApp/Facebook order message used by the product
 * page's f-commerce assist tab. Reviews themselves are persisted through
 * `repositories.reviews` (API or mock store), not localStorage.
 */
export function buildCustomerWhatsAppOrderText(params: {
  productName: string;
  colorName: string;
  size: string;
  sku: string;
  qty: number;
  priceFormatted: string;
  shareUrl: string;
}): string {
  return [
    `Assalamu Alaikum Alpona Team, I would like to order:`,
    `- Product: ${params.productName}`,
    `- Color / Size: ${params.colorName} / ${params.size}`,
    `- SKU: ${params.sku} (Qty: ${params.qty})`,
    `- Unit Price: ${params.priceFormatted}`,
    `- Link: ${params.shareUrl}`,
  ].join('\n');
}
