/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  HelpCircle,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { ErrorBanner } from '../../shared/ui/Primitives';
import type { Outlet } from '../../shared/types/domain';
import type { SupportPageSlug } from '../auth-rbac/authHelpers';
import {
  FAQ_ITEMS,
  POLICY_DOCUMENTS,
  SUPPORT_CHANNELS,
  type FaqCategory,
} from './trustContent';

interface SupportPagesViewProps {
  activePage: SupportPageSlug;
  onSelectPage: (page: SupportPageSlug) => void;
  onTrackOrder: () => void;
}

export function SupportPagesView({
  activePage,
  onSelectPage,
  onTrackOrder,
}: SupportPagesViewProps) {
  const { locale, dict } = useI18n();
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [outletsLoading, setOutletsLoading] = useState(false);
  const [outletsError, setOutletsError] = useState<string | null>(null);

  const [faqQuery, setFaqQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState<'all' | FaqCategory>('all');
  const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0].id);

  const [copiedPhone, setCopiedPhone] = useState(false);
  const [msgName, setMsgName] = useState('');
  const [msgContact, setMsgContact] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgError, setMsgError] = useState<string | null>(null);
  const [msgSent, setMsgSent] = useState(false);

  const loadOutlets = () => {
    setOutletsLoading(true);
    setOutletsError(null);
    void repositories.settings
      .listOutlets()
      .then((rows) => setOutlets(rows.filter((o) => o.isActive)))
      .catch(() => setOutletsError(dict.storefront.loadErrorBody))
      .finally(() => setOutletsLoading(false));
  };

  useEffect(() => {
    if (activePage !== 'contact' || outlets.length > 0) return;
    loadOutlets();
  }, [activePage]);

  const navItems: ReadonlyArray<{ id: SupportPageSlug; label: string }> = [
    { id: 'contact', label: dict.trust.navContact },
    { id: 'faq', label: dict.trust.navFaq },
    { id: 'returns', label: dict.trust.navReturns },
    { id: 'shipping', label: dict.trust.navShipping },
    { id: 'privacy', label: dict.trust.navPrivacy },
    { id: 'terms', label: dict.trust.navTerms },
  ];

  const faqCategories: ReadonlyArray<{ id: 'all' | FaqCategory; label: string }> = [
    { id: 'all', label: dict.trust.faqAll },
    { id: 'orders', label: dict.trust.faqOrders },
    { id: 'payments', label: dict.trust.faqPayments },
    { id: 'returns', label: dict.trust.faqReturns },
    { id: 'outlets', label: dict.trust.faqOutlets },
  ];

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (faqCategory !== 'all' && item.category !== faqCategory) return false;
      if (!q) return true;
      const haystack = `${item.question.en} ${item.question.bn} ${item.answer.en} ${item.answer.bn}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [faqCategory, faqQuery]);

  const handleCopySupportPhone = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(SUPPORT_CHANNELS.whatsappDisplay).catch(() => {});
    }
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 2000);
  };

  const handleMessageSubmit = (e: FormEvent) => {
    e.preventDefault();
    setMsgError(null);
    if (!msgName.trim() || msgContact.trim().length < 5 || msgBody.trim().length < 6) {
      setMsgError(dict.trust.messageError);
      return;
    }
    setMsgSent(true);
    setMsgName('');
    setMsgContact('');
    setMsgBody('');
  };

  const policyDoc =
    activePage !== 'contact' && activePage !== 'faq' ? POLICY_DOCUMENTS[activePage] : null;

  const whatsappHref = `https://wa.me/${SUPPORT_CHANNELS.whatsappDigits}?text=${encodeURIComponent(
    locale === 'bn'
      ? 'হ্যালো আলপনা, আমার অর্ডার বা সাইজ সম্পর্কে সহায়তা চাই।'
      : 'Hello Alpona, I need help with sizing, an order, or outlet pickup.',
  )}`;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-stone-900">{dict.trust.supportTitle}</h1>
        <p className="text-sm text-stone-600 max-w-2xl">{dict.trust.supportSubtitle}</p>
      </div>

      <nav
        aria-label={dict.trust.supportTitle}
        className="flex flex-wrap gap-2 border-b border-stone-200 pb-4"
      >
        {navItems.map((item) => {
          const isActive = item.id === activePage;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPage(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-teal-700 text-white'
                  : 'bg-white border border-stone-200 text-stone-700 hover:border-stone-300 hover:text-stone-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {activePage === 'contact' && (
        <div className="space-y-8">
          <div className="grid gap-6 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-teal-700" />
                <h2 className="text-base font-semibold text-stone-900">
                  {dict.trust.directSupportHeading}
                </h2>
              </div>
              <p className="text-sm text-stone-600 leading-relaxed">
                {dict.trust.directSupportBody}
              </p>

              <div className="space-y-2.5 text-sm text-stone-700 pt-1">
                <div className="flex items-center justify-between gap-3 rounded-lg bg-stone-50 border border-stone-200 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 font-mono text-xs text-stone-900">
                    <Phone className="w-3.5 h-3.5 text-teal-700" />
                    {SUPPORT_CHANNELS.whatsappDisplay}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySupportPhone}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    {copiedPhone ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPhone ? dict.trust.numberCopied : dict.trust.copyNumber}</span>
                  </button>
                </div>

                <a
                  href={`mailto:${SUPPORT_CHANNELS.email}`}
                  className="flex items-center gap-2 rounded-lg bg-stone-50 border border-stone-200 px-3.5 py-2.5 text-xs text-stone-800 hover:border-teal-700 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-teal-700" />
                  <span>{SUPPORT_CHANNELS.email}</span>
                </a>

                <p className="flex items-center gap-2 text-xs text-stone-500 px-1">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{locale === 'bn' ? SUPPORT_CHANNELS.hoursBn : SUPPORT_CHANNELS.hoursEn}</span>
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{dict.trust.whatsappCta}</span>
                </a>
                <button
                  type="button"
                  onClick={onTrackOrder}
                  className="px-4 py-2.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
                >
                  {dict.actions.trackOrderBtn}
                </button>
              </div>
            </div>

            <form
              onSubmit={handleMessageSubmit}
              className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-stone-900">
                {dict.trust.messageFormHeading}
              </h2>

              {msgSent && (
                <div
                  role="status"
                  className="rounded-lg border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-900 space-y-0.5"
                >
                  <p className="font-semibold">{dict.trust.messageSuccessTitle}</p>
                  <p>{dict.trust.messageSuccessBody}</p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="support-name" className="block text-xs font-medium text-stone-600 mb-1.5">
                    {dict.trust.messageName}
                  </label>
                  <input
                    id="support-name"
                    type="text"
                    required
                    value={msgName}
                    onChange={(e) => {
                      setMsgName(e.target.value);
                      if (msgSent) setMsgSent(false);
                    }}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label htmlFor="support-contact" className="block text-xs font-medium text-stone-600 mb-1.5">
                    {dict.trust.messageContact}
                  </label>
                  <input
                    id="support-contact"
                    type="text"
                    required
                    value={msgContact}
                    onChange={(e) => setMsgContact(e.target.value)}
                    placeholder="017XXXXXXXX / email"
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="support-body" className="block text-xs font-medium text-stone-600 mb-1.5">
                  {dict.trust.messageBody}
                </label>
                <textarea
                  id="support-body"
                  rows={4}
                  required
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              {msgError && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  {msgError}
                </p>
              )}

              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
              >
                {dict.trust.messageSubmit}
              </button>
            </form>
          </div>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-stone-900">{dict.trust.outletsHeading}</h2>

            {outletsLoading && (
              <div className="grid gap-4 sm:grid-cols-3" aria-busy="true">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="h-36 bg-stone-200 rounded-xl animate-pulse" />
                ))}
              </div>
            )}

            {outletsError && (
              <ErrorBanner
                title={dict.storefront.loadErrorTitle}
                body={outletsError}
                onRetry={loadOutlets}
                retryLabel={dict.actions.retry}
              />
            )}

            {!outletsLoading && !outletsError && (
              <div className="grid gap-4 md:grid-cols-3">
                {outlets.map((outlet) => (
                  <article
                    key={outlet.id}
                    className="bg-white border border-stone-200 rounded-xl p-5 space-y-2.5"
                  >
                    <h3 className="text-sm font-semibold text-stone-900">
                      {locale === 'bn' ? outlet.nameBn : outlet.nameEn}
                    </h3>
                    <p className="text-xs text-stone-600 flex items-start gap-2 leading-relaxed">
                      <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                      <span>{outlet.address}</span>
                    </p>
                    <p className="text-xs text-stone-600 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span>{outlet.hours}</span>
                    </p>
                    <a
                      href={`tel:${outlet.phone}`}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-teal-700 hover:text-teal-800 pt-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{outlet.phone}</span>
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activePage === 'faq' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder={dict.trust.faqSearchPlaceholder}
                aria-label={dict.trust.faqSearchPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {faqCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFaqCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    faqCategory === cat.id
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredFaqs.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
              <HelpCircle className="w-6 h-6 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600">{dict.trust.faqEmpty}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFaqs.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    className="bg-white border border-stone-200 rounded-xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      aria-expanded={isOpen}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-stone-50 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-stone-900">
                        {locale === 'bn' ? item.question.bn : item.question.en}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 pt-1 text-sm text-stone-600 leading-relaxed border-t border-stone-100">
                        {locale === 'bn' ? item.answer.bn : item.answer.en}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {policyDoc && (
        <article className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 max-w-3xl space-y-6">
          <header className="space-y-2 border-b border-stone-200 pb-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700">
              <ShieldCheck className="w-4 h-4" />
              <span>{locale === 'bn' ? policyDoc.updatedAt.bn : policyDoc.updatedAt.en}</span>
            </div>
            <h2 className="text-xl font-semibold text-stone-900">
              {locale === 'bn' ? policyDoc.title.bn : policyDoc.title.en}
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              {locale === 'bn' ? policyDoc.subtitle.bn : policyDoc.subtitle.en}
            </p>
          </header>

          <div className="space-y-6">
            {policyDoc.sections.map((section, idx) => (
              <section key={idx} className="space-y-2.5">
                <h3 className="text-base font-semibold text-stone-900">
                  {locale === 'bn' ? section.heading.bn : section.heading.en}
                </h3>
                {section.paragraphs.map((p, pIdx) => (
                  <p key={pIdx} className="text-sm text-stone-700 leading-relaxed">
                    {locale === 'bn' ? p.bn : p.en}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1.5 text-sm text-stone-700">
                    {section.bullets.map((b, bIdx) => (
                      <li key={bIdx}>{locale === 'bn' ? b.bn : b.en}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="pt-5 border-t border-stone-200 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onSelectPage('contact')}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {dict.trust.navContact}
            </button>
            <button
              type="button"
              onClick={onTrackOrder}
              className="px-4 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:border-stone-400 rounded-lg cursor-pointer"
            >
              {dict.actions.trackOrderBtn}
            </button>
          </div>
        </article>
      )}
    </div>
  );
}
