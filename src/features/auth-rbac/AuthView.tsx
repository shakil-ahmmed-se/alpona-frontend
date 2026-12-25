/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Info, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { mockDbStore } from '../../services/mockDb';
import { Role } from '../../shared/types/domain';
import { repositories } from '../../services/repositories';
import { normalizeBdPhone } from '../checkout/checkoutHelpers';
import {
  DEMO_CUSTOMER_EMAIL,
  DEMO_CUSTOMER_PHONE,
  DEMO_OTP_CODE,
  formatPhoneMasked,
  isValidBdMobile,
  isValidOtpCode,
} from './authHelpers';
import { CustomerAccountPanel } from './CustomerAccountPanel';

type AuthMethodTab = 'otp' | 'email';

interface AuthViewProps {
  onSuccessNavigate: (target: 'shop' | 'backoffice') => void;
  onTrackOrder?: (orderNumber: string, phone: string) => void;
}

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M21.35 11.1H12v3.2h5.35c-.25 1.4-1.65 4.1-5.35 4.1-3.2 0-5.8-2.65-5.8-5.9s2.6-5.9 5.8-5.9c1.85 0 3.05.8 3.75 1.45l2.55-2.45C16.7 4.05 14.55 3.1 12 3.1 7.05 3.1 3.1 7.1 3.1 12s3.95 8.9 8.9 8.9c5.15 0 8.55-3.6 8.55-8.7 0-.6-.05-1-.2-1.1Z"
      />
    </svg>
  );
}

const BACKEND_DEMO_CREDENTIALS = [
  { userId: 'usr-admin', email: 'admin@alpona.com', password: 'Admin@1234', role: Role.Admin, label: 'Admin (All Outlets)', outletSummary: 'Dhanmondi · Gulshan · Chattogram' },
  { userId: 'usr-manager', email: 'manager@alpona.com', password: 'Manager@1234', role: Role.Manager, label: 'Dhanmondi Manager', outletSummary: 'Dhanmondi Only' },
  { userId: 'usr-sales', email: 'sales@alpona.com', password: 'Sales@1234', role: Role.Sales, label: 'Sales Associate', outletSummary: 'Dhanmondi Only' },
  { userId: 'usr-customer', email: 'rahim@example.com', password: 'Customer@1234', role: Role.Customer, label: 'Customer Account', outletSummary: 'Own Orders Only' },
];

export function AuthView({ onSuccessNavigate, onTrackOrder }: AuthViewProps) {
  const { session, login, loginWithGoogleCode, logout } = useAuth();
  const { dict } = useI18n();
  const credentials =
    repositories.dataSource === 'api'
      ? BACKEND_DEMO_CREDENTIALS
      : mockDbStore.getDb().credentials;

  const [tab, setTab] = useState<AuthMethodTab>('otp');
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [googleNoticeOpen, setGoogleNoticeOpen] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleCompleting, setGoogleCompleting] = useState(false);
  const googleHandledRef = useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Completes the server-side Google OAuth redirect: the backend sends the
  // browser back to /auth?google_code=<one-time code> (or google_error=<reason>).
  useEffect(() => {
    if (googleHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('google_code');
    const errorCode = params.get('google_error');
    if (!code && !errorCode) return;
    googleHandledRef.current = true;

    params.delete('google_code');
    params.delete('google_error');
    const remaining = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`,
    );

    if (errorCode) {
      const message =
        errorCode === 'access_denied'
          ? dict.auth.googleCancelled
          : errorCode === 'not_configured'
            ? dict.auth.googleNotConfigured
            : errorCode === 'staff_not_allowed'
              ? dict.auth.googleStaffNotAllowed
              : errorCode === 'email_not_verified'
                ? dict.auth.googleEmailNotVerified
                : dict.auth.googleFailed;
      setGoogleError(message);
      setGoogleCompleting(false);
      return;
    }
    if (!code) return;

    setGoogleCompleting(true);
    setGoogleError(null);
    loginWithGoogleCode(code)
      .then((next) => {
        onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
      })
      .catch(() => {
        setGoogleError(dict.auth.googleFailed);
      })
      .finally(() => {
        setGoogleCompleting(false);
      });
  }, [dict, loginWithGoogleCode, onSuccessNavigate]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const next = await login(email, password);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'auth.rateLimited') {
        setErrorMsg(dict.auth.rateLimited);
      } else {
        setErrorMsg(dict.auth.invalidCredentials);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const next = await repositories.auth.register(name, email, password);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpMessage(null);
    const cleaned = normalizeBdPhone(phoneInput);
    setPhoneInput(cleaned);
    if (!isValidBdMobile(cleaned)) {
      setOtpError(dict.validation.bd_phone_invalid);
      return;
    }
    setOtpSent(true);
    setOtpCode('');
    setResendSeconds(30);
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpMessage(null);
    const cleaned = normalizeBdPhone(phoneInput);
    if (!isValidOtpCode(otpCode) || otpCode.trim() !== DEMO_OTP_CODE) {
      setOtpError(dict.auth.otpInvalid);
      return;
    }

    if (cleaned !== DEMO_CUSTOMER_PHONE) {
      setOtpMessage(dict.auth.otpOtherPhoneNotice.replace('{demoPhone}', DEMO_CUSTOMER_PHONE));
      return;
    }

    setSubmitting(true);
    try {
      const next = await login(DEMO_CUSTOMER_EMAIL, 'password123');
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : dict.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  }

  function handleResendOtp() {
    if (resendSeconds > 0) return;
    setOtpError(null);
    setOtpMessage(null);
    setOtpCode('');
    setResendSeconds(30);
  }

  function handleGoogleClick() {
    setGoogleError(null);
    const url = repositories.auth.getGoogleLoginUrl();
    if (!url) {
      setGoogleNoticeOpen(true);
      return;
    }
    setGoogleNoticeOpen(false);
    setGoogleCompleting(true);
    window.location.assign(url);
  }

  async function handleQuickSignIn(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setErrorMsg(null);
    setOtpError(null);
    setSubmitting(true);
    try {
      const next = await login(demoEmail, demoPassword);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : dict.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  }

  const normalizedPhone = normalizeBdPhone(phoneInput);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-stone-900">{dict.auth.title}</h1>
        <p className="text-sm text-stone-600 max-w-2xl">{dict.auth.subtitle}</p>
      </div>

      {session && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700">{dict.auth.sessionActive}</p>
            <p className="text-base font-semibold text-stone-900">
              {session.user.name} · <span className="capitalize">{session.user.role}</span>
            </p>
            <p className="text-xs text-stone-500">{session.user.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:border-stone-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {dict.nav.signOut}
            </button>
          </div>
        </div>
      )}

      {session?.user.role === Role.Customer && onTrackOrder && (
        <CustomerAccountPanel session={session} onTrackOrder={onTrackOrder} />
      )}

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div role="tablist" aria-label={dict.auth.submit} className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-lg">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'otp'}
              onClick={() => {
                setTab('otp');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'otp'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{dict.auth.tabPhoneOtp}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'email'}
              onClick={() => {
                setTab('email');
                setOtpError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'email'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{dict.auth.tabEmail}</span>
            </button>
          </div>

          {tab === 'otp' ? (
            !otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-stone-600 mb-1.5">
                    {dict.auth.phoneLabel}
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      if (otpError) setOtpError(null);
                    }}
                    onBlur={() => setPhoneInput((prev) => normalizeBdPhone(prev))}
                    placeholder={dict.auth.phonePlaceholder}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 font-mono"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                    <span>{dict.checkout.phoneHint}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(DEMO_CUSTOMER_PHONE);
                        setOtpError(null);
                      }}
                      className="text-teal-700 hover:text-teal-800 font-medium underline underline-offset-2 cursor-pointer"
                    >
                      {dict.auth.useSamplePhone}
                    </button>
                  </div>
                </div>

                {otpError && (
                  <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                    {otpError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                >
                  {dict.auth.sendOtp}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <p>
                    {dict.auth.otpSentBanner
                      .replace('{code}', DEMO_OTP_CODE)
                      .replace('{phone}', formatPhoneMasked(normalizedPhone))}
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-otp" className="block text-xs font-medium text-stone-600">
                      {dict.auth.otpLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setOtpError(null);
                        setOtpMessage(null);
                      }}
                      className="text-[11px] font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                    >
                      {dict.auth.changePhone}
                    </button>
                  </div>
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (otpError) setOtpError(null);
                    }}
                    placeholder={dict.auth.otpPlaceholder}
                    className="w-full px-3 py-2.5 text-base tracking-[0.3em] text-center font-mono border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                {otpError && (
                  <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                    {otpError}
                  </p>
                )}

                {otpMessage && (
                  <div className="text-xs text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2">
                    <p>{otpMessage}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(DEMO_CUSTOMER_PHONE);
                        setOtpCode(DEMO_OTP_CODE);
                        setOtpMessage(null);
                      }}
                      className="text-xs font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                    >
                      {dict.auth.useSamplePhone} ({DEMO_CUSTOMER_PHONE})
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? '...' : dict.auth.verifyOtp}
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendSeconds > 0}
                    onClick={handleResendOtp}
                    className="text-xs font-medium text-stone-600 hover:text-teal-700 disabled:text-stone-400 cursor-pointer disabled:cursor-default"
                  >
                    {resendSeconds > 0
                      ? dict.auth.resendIn.replace('{seconds}', String(resendSeconds))
                      : dict.auth.resendOtp}
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={authMode === 'register' ? handleRegister : handleEmailSubmit} className="space-y-4">
              {authMode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-stone-600 mb-1.5">
                    Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              )}
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-stone-600 mb-1.5">
                  {dict.auth.email}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-stone-600 mb-1.5">
                  {dict.auth.password}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'register' ? 'signin' : 'register');
                  setErrorMsg(null);
                }}
                className="w-full text-xs text-teal-700 hover:text-teal-800 font-medium underline underline-offset-2 cursor-pointer"
              >
                {authMode === 'register' ? 'Already have an account? Sign in' : "Don't have an account? Create one"}
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? '...' : authMode === 'register' ? 'Create Account' : dict.auth.submit}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-stone-200 space-y-3">
            <button
              type="button"
              disabled={googleCompleting}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-60 disabled:cursor-default rounded-lg transition-colors cursor-pointer"
            >
              <GoogleGlyph />
              <span>
                {googleCompleting ? dict.auth.googleCompleting : dict.auth.googleButton}
              </span>
            </button>

            {googleError && (
              <p
                role="alert"
                className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3"
              >
                {googleError}
              </p>
            )}

            {googleNoticeOpen && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700"
              >
                <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <p>{dict.auth.googleNotice}</p>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-stone-900">{dict.auth.demoAccounts}</h2>
          </div>

          <div className="divide-y divide-stone-100">
            {credentials.map((cred) => (
              <div
                key={cred.userId}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-stone-900">{cred.label}</p>
                  <p className="text-xs text-stone-500">
                    <span className="font-mono">{cred.email}</span> · {cred.outletSummary}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleQuickSignIn(cred.email, cred.password)}
                  className="px-3.5 py-1.5 text-xs font-medium text-teal-800 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {dict.auth.oneClickLogin} {cred.role}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
