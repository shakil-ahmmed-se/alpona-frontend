/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Download, Printer, Receipt, FileText, X } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import type { Invoice, Order, Outlet, PaymentAttempt } from '../../shared/types/domain';
import { formatBdt } from '../../shared/utils/money';

interface OrderInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  order: Order;
  outlet: Outlet;
  invoice: Invoice | null;
  attempts: PaymentAttempt[];
  initialFormat?: 'a4' | 'thermal';
}

export function OrderInvoiceModal({
  open,
  onClose,
  order,
  outlet,
  invoice,
  attempts,
  initialFormat = 'a4',
}: OrderInvoiceModalProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const [format, setFormat] = useState<'a4' | 'thermal'>(initialFormat);

  useEffect(() => {
    setFormat(initialFormat);
  }, [initialFormat, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const paidAttempt = attempts.find((a) => a.trxId);
  const invoiceNum = invoice?.invoiceNumber ?? `${outlet.invoicePrefix}-PROFORMA-${order.orderNumber}`;
  const issuedDate = new Date(invoice?.issuedAt ?? order.createdAt).toLocaleString(
    locale === 'bn' ? 'bn-BD' : 'en-GB',
  );

  const handleDownload = () => {
    const lines = [
      `ALPONA RETAIL — OFFICIAL TAX INVOICE (${format.toUpperCase()})`,
      `==================================================`,
      `Invoice No:   ${invoiceNum}`,
      `Order No:     ${order.orderNumber}`,
      `Channel:      ${order.channel.toUpperCase()}`,
      `Outlet:       ${outlet.nameEn} (${outlet.code})`,
      `Address:      ${outlet.address}`,
      `Issued:       ${issuedDate}`,
      `Payment:      ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})`,
      ...(paidAttempt?.trxId ? [`TrxID:        ${paidAttempt.trxId}`] : []),
      ``,
      `Customer:     ${order.shippingAddress.recipientName}`,
      `Phone:        ${order.shippingAddress.phone}`,
      `Destination:  ${order.shippingAddress.streetLine}, ${order.shippingAddress.upazila}, ${order.shippingAddress.district}, ${order.shippingAddress.division}`,
      `--------------------------------------------------`,
      ...order.items.map(
        (item) =>
          `${item.sku} | ${item.productName} (${item.colorName}/${item.size}) x${item.qty} = ${formatBdt(item.lineTotalPoisha, 'en')}`,
      ),
      `--------------------------------------------------`,
      `Subtotal:     ${formatBdt(order.subtotalPoisha, 'en')}`,
      `Discount:     -${formatBdt(order.discountPoisha, 'en')}`,
      `VAT (7.5%):   ${formatBdt(order.vatPoisha, 'en')}`,
      `Delivery Fee: ${formatBdt(order.deliveryFeePoisha, 'en')}`,
      `GRAND TOTAL:  ${formatBdt(order.grandTotalPoisha, 'en')}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invoiceNum}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 p-4 overflow-y-auto print:static print:bg-transparent print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
      onClick={onClose}
    >
      <div
        className={`bg-white border border-stone-200 rounded-xl w-full max-w-2xl p-6 sm:p-8 space-y-5 shadow-xl my-8 ${
          format === 'thermal' ? 'print:max-w-[80mm] print:p-0 print:border-none print:shadow-none' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200 print:hidden">
          <div className="inline-flex p-1 bg-stone-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setFormat('a4')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                format === 'a4'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              {dict.backoffice.invoiceFormat.a4}
            </button>
            <button
              type="button"
              onClick={() => setFormat('thermal')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                format === 'thermal'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              {dict.backoffice.invoiceFormat.thermal}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {dict.actions.downloadReceipt}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              {dict.actions.printInvoice}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {format === 'thermal' ? (
          <div className="max-w-[330px] mx-auto border border-stone-200 rounded-lg p-5 bg-stone-50/40 font-mono space-y-3 text-[11px] leading-relaxed text-stone-900 tabular-nums print-thermal-80mm">
            <div className="text-center space-y-0.5 border-b border-dashed border-stone-300 pb-3">
              <h2 id="invoice-modal-title" className="text-base font-bold tracking-tight">
                {dict.brand.name.toUpperCase()}
              </h2>
              <p className="text-stone-600">{locale === 'bn' ? outlet.nameBn : outlet.nameEn}</p>
              <p className="text-[10px] text-stone-500">{outlet.address}</p>
              <p className="text-[10px] text-stone-500">Tel: {outlet.phone}</p>
            </div>

            <div className="space-y-0.5 border-b border-dashed border-stone-300 pb-2">
              <div className="flex justify-between">
                <span>INV:</span>
                <span className="font-semibold">{invoiceNum}</span>
              </div>
              <div className="flex justify-between">
                <span>ORD:</span>
                <span>{order.orderNumber} ({order.channel.toUpperCase()})</span>
              </div>
              <div className="flex justify-between">
                <span>DATE:</span>
                <span>{issuedDate}</span>
              </div>
              <div className="flex justify-between">
                <span>CUST:</span>
                <span>{order.shippingAddress.recipientName}</span>
              </div>
              <div className="flex justify-between">
                <span>PHONE:</span>
                <span>{order.shippingAddress.phone}</span>
              </div>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-stone-300 pb-2">
              {order.items.map((item) => (
                <div key={item.id} className="space-y-0.5">
                  <p className="font-semibold">{item.productName}</p>
                  <div className="flex justify-between text-stone-700">
                    <span>
                      {item.colorName}/{item.size} x{formatCount(item.qty)} @ {formatPrice(item.unitPricePoisha)}
                    </span>
                    <span className="font-semibold text-stone-900">
                      {formatPrice(item.lineTotalPoisha)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <dl className="space-y-1 border-b border-dashed border-stone-300 pb-2">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd>{formatPrice(order.subtotalPoisha)}</dd>
              </div>
              {order.discountPoisha > 0 && (
                <div className="flex justify-between">
                  <dt>Discount {order.couponCode ? `(${order.couponCode})` : ''}</dt>
                  <dd>-{formatPrice(order.discountPoisha)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>VAT (7.5%)</dt>
                <dd>{formatPrice(order.vatPoisha)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Delivery</dt>
                <dd>{order.deliveryFeePoisha === 0 ? dict.cart.freeDelivery : formatPrice(order.deliveryFeePoisha)}</dd>
              </div>
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-stone-200">
                <dt>TOTAL</dt>
                <dd>{formatPrice(order.grandTotalPoisha)}</dd>
              </div>
            </dl>

            <div className="text-center space-y-1 pt-1 text-[10px] text-stone-600">
              <p className="font-semibold text-stone-900">
                {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
              </p>
              {paidAttempt?.trxId && <p>TrxID: {paidAttempt.trxId}</p>}
              <p>7-day size exchange with tag intact.</p>
              <p>Thank you for shopping with {dict.brand.name}.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4 print:border-none">
              <div>
                <p className="text-xs font-mono text-teal-700">{invoiceNum}</p>
                <h2 id="invoice-modal-title" className="text-xl font-bold text-stone-900">
                  {dict.brand.name} · Tax Invoice
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {locale === 'bn' ? outlet.nameBn : outlet.nameEn} · {outlet.phone}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs bg-stone-50 border border-stone-200 rounded-lg p-4">
              <div className="space-y-1">
                <p className="font-semibold text-stone-900">Billed To</p>
                <p className="text-stone-800 font-medium">{order.shippingAddress.recipientName}</p>
                <p className="font-mono text-stone-600">{order.shippingAddress.phone}</p>
                <p className="text-stone-600">
                  {order.shippingAddress.streetLine}, {order.shippingAddress.upazila},{' '}
                  {order.shippingAddress.district}, {order.shippingAddress.division}
                </p>
              </div>
              <div className="space-y-1 sm:text-right">
                <p className="font-semibold text-stone-900">Order &amp; Payment</p>
                <p className="font-mono text-stone-700">
                  {order.orderNumber} · {order.channel.toUpperCase()}
                </p>
                <p className="text-stone-600">{issuedDate}</p>
                <p className="text-stone-700 font-medium">
                  {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
                </p>
                {paidAttempt?.trxId && (
                  <p className="font-mono text-teal-700">TrxID: {paidAttempt.trxId}</p>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-stone-200 rounded-lg">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Item / SKU</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                    <th className="py-2.5 px-3 font-medium text-right">Unit</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-stone-900">{item.productName}</p>
                        <p className="text-[11px] text-stone-500">
                          {item.colorName} · {item.size} · <span className="font-mono">{item.sku}</span>
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right text-stone-700">
                        {formatCount(item.qty)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-stone-700">
                        {formatPrice(item.unitPricePoisha)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-stone-900">
                        {formatPrice(item.lineTotalPoisha)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <dl className="space-y-1.5 text-xs tabular-nums max-w-xs ml-auto">
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.subtotal}</dt>
                <dd>{formatPrice(order.subtotalPoisha)}</dd>
              </div>
              {order.discountPoisha > 0 && (
                <div className="flex justify-between text-teal-700 font-medium">
                  <dt>
                    {dict.cart.discount} {order.couponCode ? `(${order.couponCode})` : ''}
                  </dt>
                  <dd>-{formatPrice(order.discountPoisha)}</dd>
                </div>
              )}
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.vat}</dt>
                <dd>{formatPrice(order.vatPoisha)}</dd>
              </div>
              <div className="flex justify-between text-stone-600">
                <dt>{dict.cart.deliveryFee}</dt>
                <dd>
                  {order.deliveryFeePoisha === 0
                    ? dict.cart.freeDelivery
                    : formatPrice(order.deliveryFeePoisha)}
                </dd>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 border-t border-stone-200 pt-2">
                <dt>{dict.cart.grandTotal}</dt>
                <dd>{formatPrice(order.grandTotalPoisha)}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
