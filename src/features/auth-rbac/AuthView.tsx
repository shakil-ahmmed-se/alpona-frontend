/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Info, Mail, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useAuth } from '../../app/authContext';
import { useI18n } from '../../app/i18n';
import { mockDbStore } from '../../services/mockDb';
import { Role } from '../../shared/types/domain';
import { repositories } from '../../services/repositories';
import { normalizeBdPhone } from '../checkout/checkoutHelpers';
import {
  DEMO_CUSTOMER_PHONE,
  DEMO_OTP_CODE,
  extractOAuthCallback,
  formatPhoneMasked,
  isLegacyOAuthHash,
  isValidBdMobile,
  isValidOtpCode,
  type OAuthProviderId,
} from './authHelpers';
import { FacebookBrandIcon, GoogleBrandIcon } from './BrandIcons';
import { CustomerAccountPanel } from './CustomerAccountPanel';
import { useToast } from '../../shared/ui/ToastProvider';

type AuthMethodTab = 'otp' | 'email';
type SocialProvider = 'google' | 'facebook';

interface AuthViewProps {
  onSuccessNavigate: (target: 'shop' | 'backoffice') => void;
  onTrackOrder?: (orderNumber: string, phone: string) => void;
}

const BACKEND_DEMO_CREDENTIALS = [
  { userId: 'usr-admin', email: 'admin@alpona.com', password: 'Admin@1234', role: Role.Admin, label: 'Admin (All Outlets)', outletSummary: 'Dhanmondi · Gulshan · Chattogram' },
  { userId: 'usr-manager', email: 'manager@alpona.com', password: 'Manager@1234', role: Role.Manager, label: 'Dhanmondi Manager', outletSummary: 'Dhanmondi Only' },
  { userId: 'usr-sales', email: 'sales@alpona.com', password: 'Sales@1234', role: Role.Sales, label: 'Sales Associate', outletSummary: 'Dhanmondi Only' },
  { userId: 'usr-customer', email: 'rahim@example.com', password: 'Customer@1234', role: Role.Customer, label: 'Customer Account', outletSummary: 'Own Orders Only' },
];

export function AuthView({ onSuccessNavigate, onTrackOrder }: AuthViewProps) {
  const { session, login, loginWithOtp, loginWithGoogleCode, loginWithFacebookCode, logout } =
    useAuth();
  const { dict } = useI18n();
  const { toast } = useToast();
  const isApiMode = repositories.dataSource === 'api';
  const credentials = isApiMode ? BACKEND_DEMO_CREDENTIALS : mockDbStore.getDb().credentials;

  const [tab, setTab] = useState<AuthMethodTab>('otp');
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [phoneInput, setPhoneInput] = useState('');
  const samplePhone = isApiMode ? '01712345678' : DEMO_CUSTOMER_PHONE;
  const [otpSent, setOtpSent] = useState(false);
  const [otpDevCode, setOtpDevCode] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [socialError, setSocialError] = useState<{
    provider: SocialProvider;
    title: string;
    message: string;
  } | null>(null);
  const [socialCompleting, setSocialCompleting] = useState<SocialProvider | null>(null);
  const [socialNotice, setSocialNotice] = useState<SocialProvider | null>(null);
  const oauthHandledRef = useRef(false);

  function notifySignedIn(name: string) {
    toast({
      tone: 'success',
      title: dict.auth.signedInTitle,
      description: dict.auth.welcomeBack.replace('{name}', name),
    });
  }

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Completes the server-side OAuth redirect: the backend sends the browser
  // back to /auth?google_code=<one-time code> (or google_error=<reason>) and
  // /auth?facebook_code=<one-time code> (or facebook_error=<reason>).
  useEffect(() => {
    if (oauthHandledRef.current || typeof window === 'undefined') return;
    const authCopy = dict.auth;
    const callback = extractOAuthCallback(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    // Facebook can return only the legacy #_=_ marker. Remove it, and if the
    // visitor is already signed in, confirm that sign-in with a welcome toast.
    const legacyHashOnly = !callback && isLegacyOAuthHash(window.location.hash);
    if (!callback && !legacyHashOnly) return;
    oauthHandledRef.current = true;

    if (legacyHashOnly) {
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${window.location.search}`,
      );
      if (session) {
        toast({
          tone: 'success',
          title: authCopy.facebookSuccessTitle,
          description: authCopy.welcomeBack.replace('{name}', session.user.name),
          icon: <FacebookBrandIcon className="h-4 w-4" />,
        });
      }
      return;
    }
    if (!callback) return;

    // Strip the one-time code/error params (and legacy #_=_ fragment) before
    // exchanging the code so a refresh cannot replay it and the URL stays clean.
    window.history.replaceState({}, '', callback.cleanUrl);

    const provider: OAuthProviderId = callback.provider;
    const providerErrorTitle =
      provider === 'google' ? authCopy.googleErrorTitle : authCopy.facebookErrorTitle;
    const resolveErrorMessage = (): string => {
      if (provider === 'google') {
        return callback.errorCode === 'access_denied'
          ? authCopy.googleCancelled
          : callback.errorCode === 'not_configured'
            ? authCopy.googleNotConfigured
            : callback.errorCode === 'staff_not_allowed'
              ? authCopy.googleStaffNotAllowed
              : callback.errorCode === 'email_not_verified'
                ? authCopy.googleEmailNotVerified
                : authCopy.googleFailed;
      }
      return callback.errorCode === 'access_denied'
        ? authCopy.facebookCancelled
        : callback.errorCode === 'not_configured'
          ? authCopy.facebookNotConfigured
          : callback.errorCode === 'staff_not_allowed'
            ? authCopy.facebookStaffNotAllowed
            : callback.errorCode === 'email_unavailable'
              ? authCopy.facebookEmailUnavailable
              : callback.errorCode === 'account_inactive'
                ? authCopy.facebookAccountInactive
                : authCopy.facebookFailed;
    };

    if (callback.errorCode) {
      setSocialError({
        provider,
        title:
          callback.errorCode === 'access_denied' ? authCopy.cancelledTitle : providerErrorTitle,
        message: resolveErrorMessage(),
      });
      setSocialCompleting(null);
      return;
    }
    if (!callback.code) return;

    setSocialCompleting(provider);
    setSocialError(null);
    const exchange =
      provider === 'google'
        ? loginWithGoogleCode(callback.code)
        : loginWithFacebookCode(callback.code);
    exchange
      .then((next) => {
        toast({
          tone: 'success',
          title:
            provider === 'google' ? authCopy.googleSuccessTitle : authCopy.facebookSuccessTitle,
          description: authCopy.welcomeBack.replace('{name}', next.user.name),
          icon:
            provider === 'google' ? (
              <GoogleBrandIcon className="h-4 w-4" />
            ) : (
              <FacebookBrandIcon className="h-4 w-4" />
            ),
        });
        onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
      })
      .catch(() => {
        setSocialError({
          provider,
          title: providerErrorTitle,
          message: provider === 'google' ? authCopy.googleFailed : authCopy.facebookFailed,
        });
      })
      .finally(() => {
        setSocialCompleting(null);
      });
  }, [dict, loginWithGoogleCode, loginWithFacebookCode, onSuccessNavigate, session, toast]);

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
      notifySignedIn(next.user.name);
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
      notifySignedIn(next.user.name);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function requestOtp(cleaned: string) {
    setSubmitting(true);
    try {
      const result = await repositories.auth.sendOtp(cleaned);
      setPhoneInput(result.phone || cleaned);
      setOtpDevCode(result.devOtp ?? null);
      setOtpSent(true);
      setOtpCode('');
      setResendSeconds(30);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (/bd_phone_invalid|phone/i.test(message) && /400/.test(message)) {
        setOtpError(dict.validation.bd_phone_invalid);
      } else if (/429|too many/i.test(message)) {
        setOtpError(dict.auth.rateLimited);
      } else {
        setOtpError(dict.auth.otpSendFailed);
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpMessage(null);
    const cleaned = normalizeBdPhone(phoneInput);
    setPhoneInput(cleaned);
    if (!isValidBdMobile(cleaned)) {
      setOtpError(dict.validation.bd_phone_invalid);
      return;
    }
    await requestOtp(cleaned);
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpMessage(null);
    const cleaned = normalizeBdPhone(phoneInput);
    if (!isValidOtpCode(otpCode)) {
      setOtpError(dict.auth.otpInvalid);
      return;
    }

    setSubmitting(true);
    try {
      const next = await loginWithOtp(cleaned, otpCode.trim());
      notifySignedIn(next.user.name);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'auth.otpDemoPhoneOnly') {
        setOtpMessage(dict.auth.otpOtherPhoneNotice.replace('{demoPhone}', DEMO_CUSTOMER_PHONE));
      } else if (message === 'auth.otpInvalid' || /invalid otp/i.test(message)) {
        setOtpError(dict.auth.otpInvalid);
      } else {
        setOtpError(dict.auth.otpFailed);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (resendSeconds > 0 || submitting) return;
    setOtpError(null);
    setOtpMessage(null);
    setOtpCode('');
    const cleaned = normalizeBdPhone(phoneInput);
    if (!isValidBdMobile(cleaned)) {
      setOtpError(dict.validation.bd_phone_invalid);
      return;
    }
    await requestOtp(cleaned);
  }

  function handleSocialClick(provider: SocialProvider) {
    setSocialError(null);
    const url =
      provider === 'google'
        ? repositories.auth.getGoogleLoginUrl()
        : repositories.auth.getFacebookLoginUrl();
    if (!url) {
      setSocialNotice(provider);
      return;
    }
    setSocialNotice(null);
    setSocialCompleting(provider);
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
      notifySignedIn(next.user.name);
      onSuccessNavigate(next.user.role === Role.Customer ? 'shop' : 'backoffice');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : dict.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  }

  const normalizedPhone = normalizeBdPhone(phoneInput);
  const socialBusy = socialCompleting !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="space-y-2">
        <p className="storefront-eyebrow text-wine">Alpona Account</p>
        <h1 className="text-2xl font-semibold tracking-tight text-primary">{dict.auth.title}</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-secondary">{dict.auth.subtitle}</p>
      </div>

      {session && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-canvas p-6">
          <div className="space-y-1">
            <p className="storefront-eyebrow text-wine">{dict.auth.sessionActive}</p>
            <p className="text-base font-semibold text-primary">
              {session.user.name} · <span className="capitalize">{session.user.role}</span>
            </p>
            <p className="text-xs text-secondary">{session.user.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void logout()}
              className="btn btn-secondary whitespace-nowrap"
            >
              {dict.nav.signOut}
            </button>
          </div>
        </div>
      )}

      {session?.user.role === Role.Customer && onTrackOrder && (
        <CustomerAccountPanel session={session} onTrackOrder={onTrackOrder} />
      )}

      <div className="grid items-start gap-8 lg:grid-cols-12">
        <div className="space-y-5 rounded-xl border border-line bg-canvas p-6 lg:col-span-5">
          {socialError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-error-line bg-error-soft p-3.5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-error-line bg-canvas">
                {socialError.provider === 'google' ? (
                  <GoogleBrandIcon className="h-4 w-4" />
                ) : (
                  <FacebookBrandIcon className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-semibold text-error">{socialError.title}</p>
                <p className="text-xs leading-relaxed text-ink-soft">{socialError.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setSocialError(null)}
                aria-label={dict.actions.dismiss}
                className="-mr-1 -mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-secondary transition-colors hover:bg-canvas hover:text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div
            role="tablist"
            aria-label={dict.auth.submit}
            className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-surface p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'otp'}
              onClick={() => {
                setTab('otp');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === 'otp'
                  ? 'bg-canvas text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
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
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === 'email'
                  ? 'bg-canvas text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{dict.auth.tabEmail}</span>
            </button>
          </div>

          {tab === 'otp' ? (
            !otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label htmlFor="auth-phone" className="field-label">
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
                    className="field-input font-mono"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-secondary">
                    <span>{dict.checkout.phoneHint}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(samplePhone);
                        setOtpError(null);
                      }}
                      className="font-medium text-wine underline underline-offset-2 hover:text-wine-deep cursor-pointer"
                    >
                      {dict.auth.useSamplePhone}
                    </button>
                  </div>
                </div>

                {otpError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-error-line bg-error-soft p-3 text-xs text-error"
                  >
                    {otpError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary w-full"
                >
                  {submitting ? '…' : dict.auth.sendOtp}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs text-warning">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>
                    {otpDevCode
                      ? (isApiMode ? dict.auth.otpSentDev : dict.auth.otpSentBanner)
                          .replace('{code}', otpDevCode)
                          .replace('{phone}', formatPhoneMasked(normalizedPhone))
                      : dict.auth.otpSentGeneric.replace(
                          '{phone}',
                          formatPhoneMasked(normalizedPhone),
                        )}
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="auth-otp" className="field-label mb-0">
                      {dict.auth.otpLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setOtpDevCode(null);
                        setOtpError(null);
                        setOtpMessage(null);
                      }}
                      className="text-[11px] font-medium text-wine underline underline-offset-2 hover:text-wine-deep cursor-pointer"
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
                    className="field-input text-center font-mono text-base tracking-[0.3em]"
                  />
                </div>

                {otpError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-error-line bg-error-soft p-3 text-xs text-error"
                  >
                    {otpError}
                  </p>
                )}

                {otpMessage && (
                  <div className="space-y-2 rounded-lg border border-line bg-surface p-3 text-xs text-primary">
                    <p>{otpMessage}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(samplePhone);
                        if (!isApiMode) setOtpCode(DEMO_OTP_CODE);
                        setOtpMessage(null);
                      }}
                      className="font-medium text-wine underline underline-offset-2 hover:text-wine-deep cursor-pointer"
                    >
                      {dict.auth.useSamplePhone} ({samplePhone})
                    </button>
                  </div>
                )}

                <button type="submit" disabled={submitting} className="btn btn-primary w-full">
                  {submitting ? '…' : dict.auth.verifyOtp}
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendSeconds > 0 || submitting}
                    onClick={() => void handleResendOtp()}
                    className="text-xs font-medium text-secondary underline-offset-2 hover:text-wine hover:underline disabled:cursor-default disabled:text-disabled cursor-pointer"
                  >
                    {resendSeconds > 0
                      ? dict.auth.resendIn.replace('{seconds}', String(resendSeconds))
                      : dict.auth.resendOtp}
                  </button>
                </div>
              </form>
            )
          ) : (
            <form
              onSubmit={authMode === 'register' ? handleRegister : handleEmailSubmit}
              className="space-y-4"
            >
              {authMode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="field-label">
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
                    className="field-input"
                  />
                </div>
              )}
              <div>
                <label htmlFor="auth-email" className="field-label">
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
                  className="field-input"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="field-label">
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
                  className="field-input"
                />
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-lg border border-error-line bg-error-soft p-3 text-xs text-error"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'register' ? 'signin' : 'register');
                  setErrorMsg(null);
                }}
                className="w-full text-xs font-medium text-wine underline underline-offset-2 hover:text-wine-deep cursor-pointer"
              >
                {authMode === 'register'
                  ? 'Already have an account? Sign in'
                  : "Don't have an account? Create one"}
              </button>

              <button type="submit" disabled={submitting} className="btn btn-primary w-full">
                {submitting
                  ? '…'
                  : authMode === 'register'
                    ? 'Create Account'
                    : dict.auth.submit}
              </button>
            </form>
          )}

          <div className="space-y-3 border-t border-line pt-4">
            <p className="text-center text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
              or continue with
            </p>
            <button
              type="button"
              disabled={socialBusy}
              onClick={() => handleSocialClick('google')}
              className="btn btn-secondary w-full"
            >
              <GoogleBrandIcon className="h-4 w-4" />
              <span>
                {socialCompleting === 'google'
                  ? dict.auth.googleCompleting
                  : dict.auth.googleButton}
              </span>
            </button>
            <button
              type="button"
              disabled={socialBusy}
              onClick={() => handleSocialClick('facebook')}
              className="btn btn-secondary w-full"
            >
              <FacebookBrandIcon className="h-4 w-4" />
              <span>
                {socialCompleting === 'facebook'
                  ? dict.auth.facebookCompleting
                  : dict.auth.facebookButton}
              </span>
            </button>

            {socialNotice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-line bg-surface p-3 text-xs text-secondary"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-wine" aria-hidden="true" />
                <p>
                  {socialNotice === 'google'
                    ? dict.auth.googleNotice
                    : dict.auth.facebookNotice}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-line bg-canvas p-6 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
            <h2 className="text-base font-semibold text-primary">{dict.auth.demoAccounts}</h2>
          </div>

          <div className="divide-y divide-line">
            {credentials.map((cred) => (
              <div
                key={cred.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-primary">{cred.label}</p>
                  <p className="text-xs text-secondary">
                    <span className="font-mono">{cred.email}</span> · {cred.outletSummary}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleQuickSignIn(cred.email, cred.password)}
                  className="btn btn-secondary btn-sm whitespace-nowrap"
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
