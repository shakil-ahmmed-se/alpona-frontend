/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  CreditCard,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../app/i18n';
import type { SimulatedGatewayOutcome } from '../payments/stateMachine';
import { repositories } from '../../services/repositories';
import { initiateSslCommerzPayment } from '../../services/repositories/http/httpRepositories';
import {
  OrderPaymentStatus,
  PaymentProviderCode,
  type Order,
  type PaymentAttempt,
} from '../../shared/types/domain';

interface PaymentGatewaySimulatorProps {
  order: Order;
  attempt: PaymentAttempt;
  channelHint?: 'bkash' | 'nagad' | 'card';
  onPaymentSucceeded: (updatedOrder: Order, updatedAttempt: PaymentAttempt) => void;
  onSwitchedToCod: (updatedOrder: Order) => void;
}

export function PaymentGatewaySimulator({
  order,
  attempt,
  channelHint,
  onPaymentSucceeded,
  onSwitchedToCod,
}: PaymentGatewaySimulatorProps) {
  const { dict, formatPrice, formatCount } = useI18n();
  const [currentOrder, setCurrentOrder] = useState<Order>(order);
  const [currentAttempt, setCurrentAttempt] = useState<PaymentAttempt>(attempt);
  const [selectedOutcome, setSelectedOutcome] = useState<SimulatedGatewayOutcome>('success');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!order.reservationExpiresAt) return 15 * 60;
    return Math.max(0, Math.floor((Date.parse(order.reservationExpiresAt) - Date.now()) / 1000));
  });

  useEffect(() => {
    setCurrentOrder(order);
    setCurrentAttempt(attempt);
  }, [order, attempt]);

  useEffect(() => {
    if (repositories.dataSource !== 'api' || order.paymentMethod !== PaymentProviderCode.SslCommerz) return;
    let cancelled = false;
    void initiateSslCommerzPayment(order.id).then(({ redirectUrl }) => {
      if (!cancelled) window.location.assign(redirectUrl);
    }).catch((err) => {
      if (!cancelled) setErrorMsg(err instanceof Error ? err.message : 'Could not open SSLCommerz');
    });
    return () => { cancelled = true; };
  }, [order.id, order.paymentMethod]);

  // In API mode only SSLCommerz has a real gateway adapter. Never present the
  // local "Approve payment" simulator for bKash as if it were a live provider.
  const unsupportedApiProvider =
    repositories.dataSource === 'api' && order.paymentMethod === PaymentProviderCode.Bkash;

  useEffect(() => {
    if (!currentOrder.reservationExpiresAt) return;
    const timer = setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((Date.parse(currentOrder.reservationExpiresAt!) - Date.now()) / 1000),
      );
      setSecondsLeft(diff);
    }, 1000);
    return () => clearInterval(timer);
  }, [currentOrder.reservationExpiresAt]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const effectiveChannel =
    channelHint ??
    (currentOrder.paymentMethod === PaymentProviderCode.Bkash ? 'bkash' : 'card');
  const headerBgClass =
    effectiveChannel === 'bkash'
      ? 'bg-[#D12053]'
      : effectiveChannel === 'nagad'
        ? 'bg-[#EA580C]'
        : 'bg-stone-900';
  const headerTitle =
    effectiveChannel === 'bkash'
      ? 'bKash Wallet Checkout'
      : effectiveChannel === 'nagad'
        ? 'Nagad via SSLCommerz'
        : 'Card Payment via SSLCommerz';
  const isFailed = currentOrder.paymentStatus === OrderPaymentStatus.PaymentFailed;
  const isRealSsl = repositories.dataSource === 'api' && currentOrder.paymentMethod === PaymentProviderCode.SslCommerz;
  if (isRealSsl) {
    return <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
      <h3 className="font-semibold text-stone-900">Redirecting to SSLCommerz</h3>
      <p className="text-sm text-stone-600">Your secure payment page is opening. Keep this window open until payment is complete.</p>
      {errorMsg && <p role="alert" className="text-sm text-rose-700">{errorMsg}</p>}
      <button type="button" className="text-sm text-teal-700 underline" onClick={() => window.location.reload()}>Try again</button>
    </div>;
  }

  if (unsupportedApiProvider) {
    return <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 space-y-2">
      <h3 className="font-semibold text-amber-950">bKash gateway is not configured</h3>
      <p className="text-sm text-amber-900">Choose Card or Nagad via SSLCommerz to continue with the real sandbox gateway.</p>
    </div>;
  }

  const handleConfirmGateway = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await repositories.orders.verifyPayment(
        currentOrder.id,
        currentAttempt.id,
        selectedOutcome,
      );
      setCurrentOrder(res.order);
      setCurrentAttempt(res.attempt);
      if (res.order.paymentStatus === OrderPaymentStatus.Paid) {
        onPaymentSucceeded(res.order, res.attempt);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRetry = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await repositories.orders.retryPayment(
        currentOrder.id,
        currentOrder.paymentMethod,
      );
      setCurrentOrder(res.order);
      if (res.attempt) {
        setCurrentAttempt(res.attempt);
      }
      setSelectedOutcome('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not retry payment');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchCod = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await repositories.orders.retryPayment(
        currentOrder.id,
        PaymentProviderCode.Cod,
      );
      onSwitchedToCod(res.order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not switch to COD');
    } finally {
      setBusy(false);
    }
  };

  const outcomeChoices: ReadonlyArray<{ id: SimulatedGatewayOutcome; label: string }> = [
    { id: 'success', label: dict.payment.outcomeSuccess },
    { id: 'insufficient_balance', label: dict.payment.outcomeInsufficient },
    { id: 'wrong_pin', label: dict.payment.outcomeWrongPin },
    { id: 'timeout', label: dict.payment.outcomeTimeout },
    { id: 'user_cancelled', label: dict.payment.outcomeCancelled },
  ];

  return (
    <div className="max-w-xl mx-auto bg-white border border-stone-200 rounded-xl overflow-hidden shadow-sm">
      <div
        className={`px-6 py-4 text-white flex items-center justify-between gap-4 ${headerBgClass}`}
      >
        <div className="flex items-center gap-2.5">
          <CreditCard className="w-5 h-5" />
          <div>
            <p className="text-[11px] uppercase tracking-wider opacity-85">
              {dict.payment.gatewayTitle}
            </p>
            <h2 className="text-lg font-semibold">{headerTitle}</h2>
          </div>
        </div>
        <ShieldCheck className="w-5 h-5 opacity-90" />
      </div>

      <div className="p-6 space-y-5">
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 text-xs text-amber-900 font-medium">
          {dict.payment.sandboxBadge}
        </div>

        <div className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-lg px-3.5 py-2.5 text-xs text-stone-700 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-teal-700" />
            {dict.checkout.reservationBanner
              .replace('{minutes}', formatCount(mins))
              .replace('{seconds}', formatCount(secs).padStart(2, '0'))}
          </span>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs border border-stone-200 rounded-lg p-4">
          <div>
            <dt className="text-stone-500">{dict.payment.orderNumber}</dt>
            <dd className="font-mono font-semibold text-stone-900 mt-0.5">
              {currentOrder.orderNumber}
            </dd>
          </div>
          <div>
            <dt className="text-stone-500">{dict.payment.gatewayRef}</dt>
            <dd className="font-mono text-stone-700 mt-0.5">
              {currentAttempt.gatewayPaymentId ?? currentAttempt.id}
            </dd>
          </div>
          <div className="col-span-2 border-t border-stone-100 pt-2.5 flex items-baseline justify-between">
            <dt className="text-stone-600 font-medium">{dict.payment.payableAmount}</dt>
            <dd className="text-xl font-bold text-stone-900 tabular-nums">
              {formatPrice(currentOrder.grandTotalPoisha)}
            </dd>
          </div>
        </dl>

        {errorMsg && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isFailed ? (
          <div role="alert" className="space-y-4 rounded-xl border border-error-line bg-error-soft p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-error-line bg-canvas text-error">
                <XCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-error">{dict.payment.failedTitle}</h3>
                <p className="text-xs leading-relaxed text-ink-soft">{dict.payment.failedBody}</p>
                {currentAttempt.failureReason && (
                  <p className="inline-flex rounded-md border border-error-line bg-canvas px-2 py-1 font-mono text-[11px] text-error">
                    {currentAttempt.failureReason}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRetry()}
                className="btn btn-primary btn-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {dict.actions.retryPayment}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSwitchCod()}
                className="btn btn-secondary btn-sm"
              >
                {dict.actions.switchToCod}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-stone-900">
                {dict.payment.outcomeLabel}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {outcomeChoices.map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-2.5 px-3 py-2.5 border rounded-lg text-xs cursor-pointer transition-colors ${
                      selectedOutcome === opt.id
                        ? 'border-teal-700 bg-teal-50 text-teal-900 font-medium'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="gateway-outcome"
                      value={opt.id}
                      checked={selectedOutcome === opt.id}
                      onChange={() => setSelectedOutcome(opt.id)}
                      className="text-teal-700 focus:ring-teal-700"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmGateway()}
              className="w-full py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {busy ? '...' : dict.payment.confirmOutcome}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
