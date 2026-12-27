/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { normalizeBdPhone } from '../checkout/checkoutHelpers';
import { repositories } from '../../services/repositories';
import type {
  ContactMessageSubmitResult,
  Outlet,
} from '../../shared/types/domain';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BD_MOBILE_PATTERN = /^01[3-9]\d{8}$/;

const LIMITS = {
  name: 100,
  email: 254,
  phone: 16,
  subject: 150,
  message: 2000,
} as const;

type FieldName = 'name' | 'email' | 'phone' | 'subject' | 'message';
type FieldErrors = Partial<Record<FieldName, string>>;

interface ContactFormState {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  branchId: string;
}

const EMPTY_FORM: ContactFormState = {
  name: '',
  email: '',
  phone: '',
  subject: '',
  message: '',
  branchId: '',
};

interface ContactFormProps {
  outlets: Outlet[];
  outletsLoading: boolean;
  outletsError: string | null;
  onRetryOutlets: () => void;
}

export function ContactForm({
  outlets,
  outletsLoading,
  outletsError,
  onRetryOutlets,
}: ContactFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.trust;
  const ids = useId();

  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ContactMessageSubmitResult | null>(null);

  const validateField = (field: FieldName, values: ContactFormState): string | undefined => {
    if (field === 'name') {
      const v = values.name.trim();
      if (!v) return t.messageRequiredField;
      if (v.length < 2) return t.messageNameTooShort;
      return undefined;
    }
    if (field === 'email') {
      const v = values.email.trim();
      if (!v) return t.messageRequiredField;
      if (!EMAIL_PATTERN.test(v)) return t.messageInvalidEmail;
      return undefined;
    }
    if (field === 'phone') {
      const v = values.phone.trim();
      if (!v) return t.messageRequiredField;
      const normalized = normalizeBdPhone(v);
      if (!BD_MOBILE_PATTERN.test(normalized)) return t.messageInvalidPhone;
      return undefined;
    }
    if (field === 'subject') {
      const v = values.subject.trim();
      if (!v) return t.messageRequiredField;
      if (v.length < 2) return t.messageSubjectTooShort;
      return undefined;
    }
    const v = values.message.trim();
    if (!v) return t.messageRequiredField;
    if (v.length < 10) return t.messageBodyTooShort;
    return undefined;
  };

  const validateAll = (values: ContactFormState): FieldErrors => {
    const next: FieldErrors = {};
    (['name', 'email', 'phone', 'subject', 'message'] as FieldName[]).forEach((field) => {
      const error = validateField(field, values);
      if (error) next[field] = error;
    });
    return next;
  };

  const errors: FieldErrors = {};
  (['name', 'email', 'phone', 'subject', 'message'] as FieldName[]).forEach((field) => {
    if (attemptedSubmit || touched[field]) {
      const error = validateField(field, form);
      if (error) errors[field] = error;
    }
  });

  const setField = <K extends keyof ContactFormState>(key: K, value: ContactFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (submitError) setSubmitError(null);
  };

  const markTouched = (field: FieldName) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setAttemptedSubmit(true);
    setSubmitError(null);

    const currentErrors = validateAll(form);
    if (Object.keys(currentErrors).length > 0) {
      const firstInvalid = (['name', 'email', 'phone', 'subject', 'message'] as FieldName[]).find(
        (field) => currentErrors[field],
      );
      if (firstInvalid) {
        document.getElementById(`${ids}-${firstInvalid}`)?.focus();
      }
      return;
    }

    // Branch selection is optional; ignore a stale value if outlets failed to load.
    const branchId =
      form.branchId && outlets.some((outlet) => outlet.id === form.branchId)
        ? form.branchId
        : null;

    setSubmitting(true);
    try {
      const result = await repositories.contact.submit({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: normalizeBdPhone(form.phone.trim()),
        subject: form.subject.trim(),
        message: form.message.trim(),
        branchId,
      });
      // Only a resolved backend call shows the confirmation panel.
      setConfirmation(result);
      setForm(EMPTY_FORM);
      setTouched({});
      setAttemptedSubmit(false);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      setSubmitError(
        /already submitted|409/i.test(raw) ? t.messageErrorDuplicate : t.messageErrorGeneric,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const fieldA11y = (field: FieldName) => ({
    id: `${ids}-${field}`,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${ids}-${field}-error` : undefined,
  });

  const renderError = (field: FieldName) =>
    errors[field] ? (
      <p id={`${ids}-${field}-error`} role="alert" className="mt-1.5 text-xs text-error">
        {errors[field]}
      </p>
    ) : null;

  if (confirmation) {
    return (
      <section
        aria-label={t.messageFormHeading}
        className="flex flex-col justify-center gap-4 border border-success-line bg-canvas p-6 lg:col-span-7"
      >
        <div
          role="status"
          className="flex flex-col items-start gap-3 border border-success-line bg-success-soft p-5"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-success text-white">
            <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-sans text-base font-semibold text-primary">
              {t.messageSuccessTitle}
            </h2>
            <p className="max-w-prose text-sm leading-relaxed text-secondary">
              {t.messageSuccessBody}
            </p>
          </div>
          <dl className="w-full space-y-2 border-t border-success-line pt-3 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-secondary">{t.messageReference}</dt>
              <dd className="font-mono text-primary">{confirmation.id}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-secondary">{t.messageSubject}</dt>
              <dd className="text-right text-primary">{confirmation.subject}</dd>
            </div>
          </dl>
        </div>
        <div>
          <button
            type="button"
            onClick={() => setConfirmation(null)}
            className="btn btn-secondary"
          >
            {t.messageSendAnother}
          </button>
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={t.messageFormHeading}
      className="space-y-5 border border-line bg-canvas p-6 lg:col-span-7"
    >
      <div className="space-y-1">
        <h2 className="font-sans text-lg font-semibold tracking-tight text-primary">
          {t.messageFormHeading}
        </h2>
        <p className="text-xs leading-relaxed text-secondary">
          {t.messagePrivacyNote} · {t.messageReplyTime}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${ids}-name`} className="field-label">
            {t.messageName}
            <span className="text-error" aria-hidden="true"> *</span>
          </label>
          <input
            {...fieldA11y('name')}
            type="text"
            name="name"
            autoComplete="name"
            required
            maxLength={LIMITS.name}
            value={form.name}
            placeholder={t.messageNamePlaceholder}
            onChange={(e) => setField('name', e.target.value)}
            onBlur={() => markTouched('name')}
            className="field-input"
          />
          {renderError('name')}
        </div>

        <div>
          <label htmlFor={`${ids}-email`} className="field-label">
            {t.messageEmail}
            <span className="text-error" aria-hidden="true"> *</span>
          </label>
          <input
            {...fieldA11y('email')}
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            required
            maxLength={LIMITS.email}
            value={form.email}
            placeholder={t.messageEmailPlaceholder}
            onChange={(e) => setField('email', e.target.value)}
            onBlur={() => markTouched('email')}
            className="field-input"
          />
          {renderError('email')}
        </div>

        <div>
          <label htmlFor={`${ids}-phone`} className="field-label">
            {t.messagePhone}
            <span className="text-error" aria-hidden="true"> *</span>
          </label>
          <input
            {...fieldA11y('phone')}
            type="tel"
            name="phone"
            inputMode="tel"
            autoComplete="tel"
            required
            maxLength={LIMITS.phone}
            value={form.phone}
            placeholder={t.messagePhonePlaceholder}
            onChange={(e) => setField('phone', e.target.value)}
            onBlur={() => markTouched('phone')}
            className="field-input"
          />
          {renderError('phone')}
        </div>

        <div>
          <label htmlFor={`${ids}-branch`} className="field-label">
            {t.messageBranch}
          </label>
          <select
            id={`${ids}-branch`}
            name="branchId"
            value={form.branchId}
            disabled={outletsLoading || outlets.length === 0}
            onChange={(e) => setField('branchId', e.target.value)}
            className="field-input"
            aria-describedby={
              outletsError ? `${ids}-branch-hint` : outletsLoading ? `${ids}-branch-hint` : undefined
            }
          >
            <option value="">
              {outletsLoading ? t.messageBranchLoading : t.messageBranchNone}
            </option>
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
              </option>
            ))}
          </select>
          {outletsError && (
            <p id={`${ids}-branch-hint`} className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-secondary">
              <span>{t.messageBranchUnavailable}</span>
              <button
                type="button"
                onClick={onRetryOutlets}
                className="font-medium text-wine underline underline-offset-2 hover:text-wine-deep"
              >
                {dict.actions.retry}
              </button>
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${ids}-subject`} className="field-label">
            {t.messageSubject}
            <span className="text-error" aria-hidden="true"> *</span>
          </label>
          <span className="mb-1.5 text-[11px] tabular-nums text-secondary" aria-hidden="true">
            {form.subject.length}/{LIMITS.subject}
          </span>
        </div>
        <input
          {...fieldA11y('subject')}
          type="text"
          name="subject"
          autoComplete="off"
          required
          maxLength={LIMITS.subject}
          value={form.subject}
          placeholder={t.messageSubjectPlaceholder}
          onChange={(e) => setField('subject', e.target.value)}
          onBlur={() => markTouched('subject')}
          className="field-input"
        />
        {renderError('subject')}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${ids}-message`} className="field-label">
            {t.messageBody}
            <span className="text-error" aria-hidden="true"> *</span>
          </label>
          <span className="mb-1.5 text-[11px] tabular-nums text-secondary" aria-hidden="true">
            {form.message.length}/{LIMITS.message}
          </span>
        </div>
        <textarea
          {...fieldA11y('message')}
          name="message"
          rows={6}
          required
          maxLength={LIMITS.message}
          value={form.message}
          placeholder={t.messageBodyPlaceholder}
          onChange={(e) => setField('message', e.target.value)}
          onBlur={() => markTouched('message')}
          className="field-input resize-y"
        />
        {renderError('message')}
      </div>

      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border border-error-line bg-error-soft p-3.5 text-xs leading-relaxed text-error"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-secondary">
          <span className="text-error" aria-hidden="true">*</span> {t.messageRequiredField}
        </p>
        <button type="submit" disabled={submitting} className="btn btn-primary min-w-36">
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t.messageSending}
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              {t.messageSubmit}
            </>
          )}
        </button>
      </div>
    </form>
  );
}
