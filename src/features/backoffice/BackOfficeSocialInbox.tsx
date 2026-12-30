/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  CirclePlay,
  Copy,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Music2,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useCan } from '../../app/authContext';
import { useI18n, type LocaleDict } from '../../app/i18n';
import { repositories } from '../../services/repositories';
import { subscribeRealtimeEvents } from '../../services/realtime/eventStream';
import {
  META_CONNECTED_SOCIAL_CHANNELS,
  OrderChannel,
  SOCIAL_CHANNELS,
  SOCIAL_STATUSES,
  type AuthContext,
  type ContactAssignee,
  type Locale,
  type OrderChannel as OrderChannelType,
  type Outlet,
  type Poisha,
  type SocialAccount,
  type SocialCannedReply,
  type SocialChannel,
  type SocialConversation,
  type SocialConversationDetail,
  type SocialConversationStatus,
  type SocialCreateConversationInput,
  type SocialListResult,
  type SocialMessage,
  type SocialProductMatch,
  type SocialStatus,
} from '../../shared/types/domain';
import type { SocialOrderPrefill } from './SocialPosOrderModal';
import {
  hasSocialTemplateVariables,
  resolveSocialTemplate,
  SOCIAL_TEMPLATE_VARIABLES,
  SOCIAL_TEMPLATE_VARIABLE_LABELS,
} from './socialTemplateVariables';

type SocialDict = Record<string, string>;

const REPLY_MAX = 2000;
const TEMPLATE_TITLE_MAX = 80;
const TEMPLATE_BODY_MAX = 2000;
const NOTE_MAX = 3000;
const CREATE_MESSAGE_MAX = 5000;
const SUBJECT_MAX = 150;
const NAME_MAX = 100;
const POST_URL_MAX = 2000;
const PRODUCT_LIMIT = 6;

const EMPTY_LIST_RESULT: SocialListResult = {
  items: [],
  total: 0,
  summary: { total: 0, new: 0, inProgress: 0, resolved: 0, unassigned: 0, awaitingReply: 0 },
};

const BN_CHANNEL_LABELS: Record<SocialChannel, string> = {
  FACEBOOK_COMMENT: 'ফেসবুক কমেন্ট',
  MESSENGER: 'মেসেঞ্জার',
  INSTAGRAM_COMMENT: 'ইনস্টাগ্রাম কমেন্ট',
  INSTAGRAM_DM: 'ইনস্টাগ্রাম ডিএম',
  WHATSAPP: 'হোয়াটসঅ্যাপ',
  YOUTUBE: 'ইউটিউব',
  TIKTOK: 'টিকটক',
  GOOGLE_BUSINESS: 'গুগল বিজনেস',
};

/* --------------------------------- helpers -------------------------------- */

function friendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : '';
  const cleaned = raw.replace(/^API \d+:\s*/i, '').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function socialChannelLabel(channel: SocialChannel, locale: Locale): string {
  return locale === 'bn' ? BN_CHANNEL_LABELS[channel] : channel.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function statusLabel(status: SocialConversationStatus, t: SocialDict): string {
  if (status === 'NEW') return t.statusNew;
  if (status === 'IN_PROGRESS') return t.statusInProgress;
  return t.statusResolved;
}

function formatDateTime(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatRelative(iso: string | null, locale: Locale): string {
  if (!iso) return '';
  const d = new Date(iso);
  const ms = d.getTime();
  if (Number.isNaN(ms)) return iso;
  const diffSec = Math.round((ms - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(locale === 'bn' ? 'bn' : 'en', {
      numeric: 'auto',
      style: 'narrow',
    });
    if (abs < 60) return rtf.format(Math.round(diffSec), 'second');
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), 'day');
  } catch {
    // Fall through to an absolute date.
  }
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
  }).format(d);
}

function channelBadgeClass(channel: SocialChannel): string {
  switch (channel) {
    case 'FACEBOOK_COMMENT':
    case 'MESSENGER':
      return 'border-info-line bg-info-soft text-info';
    case 'INSTAGRAM_COMMENT':
    case 'INSTAGRAM_DM':
      return 'border-wine/25 bg-wine/5 text-wine';
    case 'WHATSAPP':
      return 'border-success-line bg-success-soft text-success';
    case 'YOUTUBE':
      return 'border-error-line bg-error-soft text-error';
    default:
      return 'border-line bg-surface text-secondary';
  }
}

function statusPillClass(status: SocialConversationStatus): string {
  if (status === 'NEW') return 'border-info-line bg-info-soft text-info';
  if (status === 'IN_PROGRESS') return 'border-warning-line bg-warning-soft text-warning';
  return 'border-success-line bg-success-soft text-success';
}

function ChannelGlyph({ channel, className }: { channel: SocialChannel; className?: string }) {
  const Icon =
    channel === 'WHATSAPP'
      ? Phone
      : channel === 'YOUTUBE'
        ? CirclePlay
        : channel === 'TIKTOK'
          ? Music2
          : channel === 'GOOGLE_BUSINESS'
            ? MapPin
            : channel === 'INSTAGRAM_COMMENT' || channel === 'INSTAGRAM_DM'
              ? Camera
              : MessageCircle;
  return <Icon className={className} aria-hidden="true" />;
}

function StatusPill({
  status,
  t,
  size = 'sm',
}: {
  status: SocialConversationStatus;
  t: SocialDict;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${statusPillClass(
        status,
      )} ${size === 'md' ? 'text-xs' : 'text-[10px]'}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {statusLabel(status, t)}
    </span>
  );
}

function orderChannelForSocial(channel: SocialChannel): OrderChannelType {
  switch (channel) {
    case 'FACEBOOK_COMMENT':
    case 'MESSENGER':
      return OrderChannel.Facebook;
    case 'INSTAGRAM_COMMENT':
    case 'INSTAGRAM_DM':
      return OrderChannel.Instagram;
    case 'WHATSAPP':
      return OrderChannel.Whatsapp;
    default:
      return OrderChannel.Phone;
  }
}

function phoneFromHandle(handle: string | null): string | undefined {
  if (!handle) return undefined;
  const cleaned = handle.replace(/[\s-]/g, '');
  return /^\+?\d{10,15}$/.test(cleaned) ? cleaned : undefined;
}

function safeImageUrl(url: string | null): string | null {
  if (!url) return null;
  return /^(https?:\/\/|data:image\/)/i.test(url) ? url : null;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy copy path (e.g. non-secure origins).
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}

/* ---------------------------------- main ---------------------------------- */

interface BackOfficeSocialInboxProps {
  session: AuthContext;
  outlets: Outlet[];
  activeOutletId: string;
  onCreateOrder: (prefill: SocialOrderPrefill) => void;
  /** Incremented by the shell after an order is created from a conversation. */
  refreshSignal?: number;
}

export function BackOfficeSocialInbox({
  session,
  outlets,
  activeOutletId,
  onCreateOrder,
  refreshSignal,
}: BackOfficeSocialInboxProps) {
  const { locale, dict, formatPrice, formatCount } = useI18n();
  const t = dict.backoffice.socialInbox as unknown as SocialDict;
  const canRead = useCan('contact:read');
  const canUpdate = useCan('contact:update');
  const canAssign = useCan('contact:assign');
  const canManage = useCan('social:manage');

  /* Integration status */
  const [status, setStatus] = useState<SocialStatus | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusExpanded, setStatusExpanded] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusReloadKey, setStatusReloadKey] = useState(0);

  /* Queue filters */
  const [channelFilter, setChannelFilter] = useState<SocialChannel | ''>('');
  const [statusFilter, setStatusFilter] = useState<SocialConversationStatus | ''>('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [queryFilter, setQueryFilter] = useState('');

  /* Queue data */
  const [listResult, setListResult] = useState<SocialListResult>(EMPTY_LIST_RESULT);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [channelCounts, setChannelCounts] = useState<Record<string, number>>({});
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [countsTotal, setCountsTotal] = useState(0);
  const [awaitingCount, setAwaitingCount] = useState(0);
  const [assignees, setAssignees] = useState<ContactAssignee[]>([]);

  /* Canned reply templates */
  const [templates, setTemplates] = useState<SocialCannedReply[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templatesReloadKey, setTemplatesReloadKey] = useState(0);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templatePick, setTemplatePick] = useState('');

  /* Selected thread */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SocialConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);

  /* Thread actions */
  const [replyDraft, setReplyDraft] = useState('');
  const [replyLogOnly, setReplyLogOnly] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [retryingMessageId, setRetryingMessageId] = useState<string | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [updating, setUpdating] = useState<'status' | 'assign' | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  /* Page notices & modal */
  const [pageNotice, setPageNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [modalOpen, setModalOpen] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const threadPaneRef = useRef<HTMLDivElement | null>(null);
  const realtimeTimer = useRef<number | null>(null);

  const refreshAll = useCallback(() => {
    setReloadKey((k) => k + 1);
    setStatusReloadKey((k) => k + 1);
    setDetailReloadKey((k) => k + 1);
    setTemplatesReloadKey((k) => k + 1);
  }, []);

  /* Refresh when the shell reports a social order (and its timeline note) was created */
  const refreshSignalRef = useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal === undefined || refreshSignal === refreshSignalRef.current) return;
    refreshSignalRef.current = refreshSignal;
    setReloadKey((k) => k + 1);
    setDetailReloadKey((k) => k + 1);
  }, [refreshSignal]);

  /* Debounce search input */
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setQueryFilter(searchInput.trim());
    }, 350);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  /* Load integration status + connected accounts */
  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    setStatusError(null);
    Promise.all([
      repositories.socialInbox.getStatus(session),
      repositories.socialInbox.listAccounts(session).catch(() => [] as SocialAccount[]),
    ])
      .then(([nextStatus, nextAccounts]) => {
        if (!alive) return;
        setStatus(nextStatus);
        setAccounts(nextAccounts);
      })
      .catch((err) => {
        if (alive) setStatusError(friendlyError(err, t.errorTitle));
      });
    return () => {
      alive = false;
    };
  }, [canRead, statusReloadKey, session, t]);

  /* Load assignable staff */
  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    repositories.contact
      .listAssignees(session)
      .then((rows) => {
        if (alive) setAssignees(rows);
      })
      .catch(() => {
        if (alive) setAssignees([]);
      });
    return () => {
      alive = false;
    };
  }, [canRead, session]);

  /* Load canned reply templates */
  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    setTemplatesLoading(true);
    setTemplatesError(null);
    repositories.socialInbox
      .listTemplates(session)
      .then((rows) => {
        if (alive) setTemplates(rows);
      })
      .catch((err) => {
        if (alive) setTemplatesError(friendlyError(err, t.templateError));
      })
      .finally(() => {
        if (alive) setTemplatesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [canRead, session, t, templatesReloadKey]);

  /* Load conversation queue */
  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    setListLoading(true);
    setListError(null);
    repositories.socialInbox
      .listConversations(session, {
        channel: channelFilter || undefined,
        status: statusFilter || undefined,
        assignedTo: assigneeFilter || undefined,
        query: queryFilter || undefined,
        awaitingReply: awaitingOnly || undefined,
      })
      .then((res) => {
        if (alive) setListResult(res);
      })
      .catch((err) => {
        if (alive) setListError(friendlyError(err, t.errorTitle));
      })
      .finally(() => {
        if (alive) setListLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    canRead,
    channelFilter,
    statusFilter,
    assigneeFilter,
    awaitingOnly,
    queryFilter,
    reloadKey,
    session,
    t,
  ]);

  /* Channel + status facet counts (independent of channel/status filters) */
  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    repositories.socialInbox
      .listConversations(session, {
        assignedTo: assigneeFilter || undefined,
        query: queryFilter || undefined,
        awaitingReply: awaitingOnly || undefined,
      })
      .then((res) => {
        if (!alive) return;
        const byChannel: Record<string, number> = {};
        const byStatus: Record<string, number> = {};
        for (const item of res.items) {
          byChannel[item.channel] = (byChannel[item.channel] ?? 0) + 1;
          byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
        }
        setChannelCounts(byChannel);
        setStatusCounts(byStatus);
        setCountsTotal(res.items.length);
        setAwaitingCount(res.items.filter((item) => item.awaitingReply).length);
      })
      .catch(() => {
        // Keep previous counts; the main queue error handles visibility.
      });
    return () => {
      alive = false;
    };
  }, [canRead, assigneeFilter, awaitingOnly, queryFilter, reloadKey, session]);

  /* Load selected conversation */
  useEffect(() => {
    if (!canRead || !selectedId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setDetailError(null);
    repositories.socialInbox
      .getConversation(session, selectedId)
      .then((res) => {
        if (alive) setDetail(res);
      })
      .catch((err) => {
        if (!alive) return;
        setDetailError(friendlyError(err, t.errorTitle));
        setDetail(null);
      })
      .finally(() => {
        if (alive) setDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [canRead, selectedId, detailReloadKey, session, t]);

  /* Realtime refresh (webhook messages, replies, templates from other staff) */
  useEffect(() => {
    if (!canRead) return;
    return subscribeRealtimeEvents((evt) => {
      if (evt.type !== 'social:updated') return;
      const action = typeof evt.payload?.action === 'string' ? evt.payload.action : '';
      if (action.startsWith('template_')) {
        setTemplatesReloadKey((k) => k + 1);
      }
      if (realtimeTimer.current) window.clearTimeout(realtimeTimer.current);
      realtimeTimer.current = window.setTimeout(() => {
        setReloadKey((k) => k + 1);
        setDetailReloadKey((k) => k + 1);
      }, 450);
    });
  }, [canRead]);

  useEffect(
    () => () => {
      if (realtimeTimer.current) window.clearTimeout(realtimeTimer.current);
    },
    [],
  );

  /* Reset thread drafts when switching conversations */
  useEffect(() => {
    setReplyDraft('');
    setReplyLogOnly(false);
    setCopiedReply(false);
    setNoteDraft('');
    setBanner(null);
    setSendingReply(false);
    setRetryingMessageId(null);
    setAddingNote(false);
    setUpdating(null);
  }, [selectedId]);

  /* On narrow screens the queue is replaced by the thread; bring it into view. */
  useEffect(() => {
    if (!selectedId) return;
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const handle = window.setTimeout(() => {
      threadPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(handle);
  }, [selectedId]);

  const activeDetail = detail && detail.conversation.id === selectedId ? detail : null;
  const messageCount = activeDetail?.messages.length ?? 0;

  /* Keep the newest message visible inside the thread scroll area */
  useEffect(() => {
    const el = threadScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, selectedId]);

  if (!canRead) {
    return (
      <div className="bo-card mx-auto max-w-lg p-8 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center border border-line bg-surface text-secondary">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="font-sans text-xl font-semibold text-primary">{t.unauthorizedTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-secondary">{t.unauthorizedBody}</p>
      </div>
    );
  }

  const selectConversation = (id: string) => {
    if (id === selectedId) return;
    setDetail(null);
    setDetailError(null);
    setSelectedId(id);
  };

  const backToQueue = () => {
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
  };

  const clearFilters = () => {
    setChannelFilter('');
    setStatusFilter('');
    setAssigneeFilter('');
    setAwaitingOnly(false);
    setSearchInput('');
    setQueryFilter('');
  };

  const handleSync = async () => {
    if (syncing || !canManage) return;
    setSyncing(true);
    setStatusError(null);
    try {
      const res = await repositories.socialInbox.syncAccounts(session);
      setStatus(res.status);
      setAccounts(res.accounts);
      setPageNotice({ tone: 'success', text: t.syncDone });
    } catch (err) {
      setStatusError(friendlyError(err, t.errorTitle));
    } finally {
      setSyncing(false);
    }
  };

  /* Status + assignment updates for the open thread */
  const handleStatusChange = async (next: SocialConversationStatus) => {
    if (!activeDetail || !canUpdate || updating) return;
    setBanner(null);
    setUpdating('status');
    try {
      const updated = await repositories.socialInbox.updateConversation(
        session,
        activeDetail.conversation.id,
        { status: next },
      );
      setDetail((prev) =>
        prev && prev.conversation.id === updated.id
          ? { ...prev, conversation: updated }
          : prev,
      );
      setBanner({ tone: 'success', text: t.statusUpdated });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setBanner({ tone: 'error', text: friendlyError(err, dict.trust.messageErrorGeneric) });
    } finally {
      setUpdating(null);
    }
  };

  const handleAssignChange = async (value: string) => {
    if (!activeDetail || !canAssign || updating) return;
    setBanner(null);
    setUpdating('assign');
    try {
      const updated = await repositories.socialInbox.updateConversation(
        session,
        activeDetail.conversation.id,
        { assignedTo: value || null },
      );
      setDetail((prev) =>
        prev && prev.conversation.id === updated.id
          ? { ...prev, conversation: updated }
          : prev,
      );
      setBanner({ tone: 'success', text: t.assignUpdated });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setBanner({ tone: 'error', text: friendlyError(err, dict.trust.messageErrorGeneric) });
    } finally {
      setUpdating(null);
    }
  };

  /* Reply (Meta Graph API when connected, otherwise recorded as LOGGED) */
  const handleReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDetail || !canUpdate || sendingReply) return;
    const text = replyDraft.trim();
    if (!text) {
      setBanner({ tone: 'error', text: t.replyRequired });
      return;
    }
    if (text.length > REPLY_MAX) {
      setBanner({ tone: 'error', text: t.replyTooLong });
      return;
    }
    const conv = activeDetail.conversation;
    const channelStatus = status?.channels.find((c) => c.channel === conv.channel);
    const isExternal = conv.source === 'META_WEBHOOK' && Boolean(conv.externalThreadId);
    const metaSendable = Boolean(
      isExternal &&
        channelStatus?.configured &&
        META_CONNECTED_SOCIAL_CHANNELS.includes(conv.channel),
    );
    const sendViaMeta = metaSendable && !replyLogOnly;

    setBanner(null);
    setSendingReply(true);
    try {
      const res = await repositories.socialInbox.reply(session, conv.id, text, {
        logOnly: !sendViaMeta,
      });
      setDetail((prev) => {
        if (!prev || prev.conversation.id !== conv.id) return prev;
        const exists = prev.messages.some((m) => m.id === res.message.id);
        return {
          ...prev,
          conversation: res.conversation,
          messages: exists ? prev.messages : [...prev.messages, res.message],
        };
      });
      setReplyDraft('');
      setReplyLogOnly(false);
      setCopiedReply(false);
      setBanner({
        tone: 'success',
        text: res.delivery === 'meta' ? t.replySentMeta : t.replyLogged,
      });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setBanner({ tone: 'error', text: friendlyError(err, t.replyError) });
    } finally {
      setSendingReply(false);
    }
  };

  const handleRetryMessage = async (messageId: string) => {
    if (!activeDetail || !canUpdate || retryingMessageId) return;
    const convId = activeDetail.conversation.id;
    setBanner(null);
    setRetryingMessageId(messageId);
    try {
      const res = await repositories.socialInbox.retryMessage(session, convId, messageId);
      setDetail((prev) => {
        if (!prev || prev.conversation.id !== convId) return prev;
        return {
          ...prev,
          conversation: res.conversation,
          messages: prev.messages.map((m) => (m.id === res.message.id ? res.message : m)),
        };
      });
      setBanner({ tone: 'success', text: t.retryDone });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setBanner({ tone: 'error', text: friendlyError(err, t.retryFailed) });
      setDetailReloadKey((k) => k + 1);
      setReloadKey((k) => k + 1);
    } finally {
      setRetryingMessageId(null);
    }
  };

  /* Insert a canned reply template into the composer draft (variables resolved) */
  const applyTemplate = (template: SocialCannedReply) => {
    const resolved = resolveSocialTemplate(template.body, {
      customerName: activeDetail?.conversation.customerName,
      agentName: session.user.name,
      storeName: 'Alpona',
    });
    setReplyDraft((prev) => {
      const base = prev.trimEnd();
      const next = base ? `${base}\n${resolved}` : resolved;
      return next.slice(0, REPLY_MAX);
    });
    setCopiedReply(false);
    setBanner(null);
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  const handleCopyReply = async () => {
    const text = replyDraft.trim();
    if (!text) {
      setBanner({ tone: 'error', text: t.replyRequired });
      return;
    }
    const ok = await copyText(text);
    if (ok) {
      setCopiedReply(true);
      window.setTimeout(() => setCopiedReply(false), 2200);
    } else {
      setCopiedReply(false);
      setBanner({ tone: 'error', text: t.copyFailed });
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDetail || !canUpdate || addingNote) return;
    const text = noteDraft.trim();
    if (!text) {
      setBanner({ tone: 'error', text: t.noteRequired });
      return;
    }
    if (text.length > NOTE_MAX) return;
    setBanner(null);
    setAddingNote(true);
    try {
      const note = await repositories.socialInbox.addNote(
        session,
        activeDetail.conversation.id,
        text,
      );
      setDetail((prev) => {
        if (!prev || prev.conversation.id !== activeDetail.conversation.id) return prev;
        const exists = prev.notes.some((n) => n.id === note.id);
        return exists ? prev : { ...prev, notes: [...prev.notes, note] };
      });
      setNoteDraft('');
      setBanner({ tone: 'success', text: t.noteAdded });
    } catch (err) {
      setBanner({ tone: 'error', text: friendlyError(err, dict.trust.messageErrorGeneric) });
    } finally {
      setAddingNote(false);
    }
  };

  /* Draft a reply from the product lookup's suggested text */
  const handleUseReply = (text: string) => {
    setReplyDraft(text);
    setReplyLogOnly(false);
    setCopiedReply(false);
    setBanner(null);
    window.setTimeout(() => {
      composerRef.current?.focus();
      composerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, 0);
  };

  /* Hand the product + customer details to the staff-reviewed social order modal */
  const handleCreateOrder = (product: SocialProductMatch) => {
    const conv = activeDetail?.conversation;
    if (!conv) return;
    const targetOutletId =
      activeOutletId && activeOutletId !== 'ALL' ? activeOutletId : outlets[0]?.id ?? '';
    const preferred =
      product.variants.find((v) => (v.availableByOutlet[targetOutletId] ?? 0) > 0) ??
      product.variants.find((v) => v.totalAvailable > 0);
    onCreateOrder({
      recipientName: conv.customerName,
      phone: phoneFromHandle(conv.customerHandle) ?? '',
      channel: orderChannelForSocial(conv.channel),
      deliveryNotes: `Social Inbox · ${product.nameEn}`.slice(0, 200),
      sku: preferred?.sku,
      sourceConversationId: conv.id,
    });
  };

  /* Derived integration banner state */
  const channels = status?.channels ?? [];
  const configuredCount = channels.filter((c) => c.configured).length;
  const anyConnected = configuredCount > 0;
  const allConnected = channels.length > 0 && configuredCount === channels.length;
  const statusTone: 'success' | 'warning' | 'neutral' = allConnected
    ? 'success'
    : anyConnected
      ? 'warning'
      : 'neutral';
  const setupOpen = statusExpanded ?? !anyConnected;
  const missingRows: Array<{ key: string; label: string; missing: string[] }> = channels
    .filter((c) => !c.configured && c.missing.length > 0)
    .map((c) => ({ key: c.channel, label: socialChannelLabel(c.channel, locale), missing: c.missing }));
  if (status && !status.webhookConfigured && status.webhookMissing.length > 0) {
    missingRows.push({ key: 'WEBHOOK', label: t.webhookLabel, missing: status.webhookMissing });
  }
  const missingTemplate = t.missingKeys.split('{keys}');

  /* Queue tabs + status filters */
  const channelTabs: SocialChannel[] = SOCIAL_CHANNELS.filter(
    (ch) =>
      META_CONNECTED_SOCIAL_CHANNELS.includes(ch) ||
      (channelCounts[ch] ?? 0) > 0 ||
      channelFilter === ch,
  );
  const statusOptions: Array<{ value: SocialConversationStatus | ''; label: string; count: number }> =
    [
      { value: '', label: t.statusAll, count: countsTotal },
      { value: 'NEW', label: t.statusNew, count: statusCounts.NEW ?? 0 },
      { value: 'IN_PROGRESS', label: t.statusInProgress, count: statusCounts.IN_PROGRESS ?? 0 },
      { value: 'RESOLVED', label: t.statusResolved, count: statusCounts.RESOLVED ?? 0 },
    ];
  const hasActiveFilters =
    channelFilter !== '' ||
    statusFilter !== '' ||
    assigneeFilter !== '' ||
    awaitingOnly ||
    queryFilter !== '';
  const assigneeMissingFromList =
    assigneeFilter &&
    assigneeFilter !== 'ME' &&
    assigneeFilter !== 'UNASSIGNED' &&
    !assignees.some((p) => p.id === assigneeFilter);

  /* Open thread derived state */
  const conv = activeDetail?.conversation ?? null;
  const convChannelStatus = conv && status ? status.channels.find((c) => c.channel === conv.channel) : undefined;
  const convIsExternal = Boolean(conv && conv.source === 'META_WEBHOOK' && conv.externalThreadId);
  const metaSendable = Boolean(
    conv &&
      convIsExternal &&
      convChannelStatus?.configured &&
      META_CONNECTED_SOCIAL_CHANNELS.includes(conv.channel),
  );
  const sendViaMeta = Boolean(metaSendable && !replyLogOnly);
  const assigneeOptionMissing =
    conv && conv.assignedTo && !assignees.some((p) => p.id === conv.assignedTo);

  const noticeToneClass = (tone: 'success' | 'error') =>
    tone === 'error'
      ? 'border-error-line bg-error-soft text-error'
      : 'border-success-line bg-success-soft text-success';

  return (
    <div className="space-y-5">
      {/* Page heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="storefront-eyebrow text-wine">{dict.backoffice.social}</p>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-primary">
            {t.title}
          </h1>
          <p className="max-w-2xl text-sm text-secondary">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshAll}
            disabled={listLoading}
            className="btn btn-secondary btn-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${listLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {t.refresh}
          </button>
          {canUpdate && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t.newConversation}
            </button>
          )}
        </div>
      </div>

      {pageNotice && (
        <div
          role={pageNotice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 border p-3 text-xs ${noticeToneClass(
            pageNotice.tone,
          )}`}
        >
          <div className="flex items-start gap-2.5">
            {pageNotice.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="break-words">{pageNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageNotice(null)}
            aria-label={dict.actions.dismiss}
            className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-canvas/60"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Integration status */}
      <section
        aria-label={t.title}
        className="bo-card space-y-4 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                statusTone === 'success'
                  ? 'border-success-line bg-success-soft text-success'
                  : statusTone === 'warning'
                    ? 'border-warning-line bg-warning-soft text-warning'
                    : 'border-line bg-surface text-secondary'
              }`}
            >
              {statusTone === 'success' ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : statusTone === 'warning' ? (
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Info className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="font-sans text-sm font-semibold text-primary">
                {!status && !statusError
                  ? t.loading
                  : statusTone === 'success'
                    ? t.statusConnectedTitle
                    : statusTone === 'warning'
                      ? t.statusPartialTitle
                      : t.statusNoneTitle}
              </h2>
              {status && (
                <p className="max-w-2xl text-xs leading-relaxed text-secondary">
                  {anyConnected ? t.statusConnectedBody : t.statusNoneBody}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={syncing}
                className="btn btn-secondary btn-sm"
              >
                {syncing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {syncing ? t.syncing : t.syncAccounts}
              </button>
            )}
            {status && (
              <button
                type="button"
                onClick={() => setStatusExpanded(!setupOpen)}
                aria-expanded={setupOpen}
                className="btn btn-ghost btn-sm"
              >
                {setupOpen ? t.hideSetup : t.showSetup}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${setupOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </div>

        {statusError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border border-error-line bg-error-soft p-3 text-xs text-error"
          >
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {statusError}
            </span>
            <button
              type="button"
              onClick={() => setStatusReloadKey((k) => k + 1)}
              className="btn btn-secondary btn-sm"
            >
              {dict.actions.retry}
            </button>
          </div>
        )}

        {status && (
          <ul className="flex flex-wrap gap-2">
            {channels.map((ch) => (
              <li
                key={ch.channel}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] ${
                  ch.configured
                    ? 'border-success-line bg-success-soft text-success'
                    : 'border-warning-line bg-warning-soft text-warning'
                }`}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
                <span className="font-medium">{socialChannelLabel(ch.channel, locale)}</span>
                <span className="text-secondary">
                  {ch.configured ? ch.accountName || t.connectedLabel : t.needsSetupLabel}
                </span>
              </li>
            ))}
            <li
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] ${
                status.webhookConfigured
                  ? 'border-success-line bg-success-soft text-success'
                  : 'border-warning-line bg-warning-soft text-warning'
              }`}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
              <span className="font-medium">{t.webhookLabel}</span>
              <span className="text-secondary">
                {status.webhookConfigured ? t.webhookReady : t.webhookNotReady}
              </span>
            </li>
          </ul>
        )}

        {status && setupOpen && (
          <div className="space-y-4 border-t border-line pt-4 text-xs">
            {status.mockMode && (
              <p className="border border-info-line bg-info-soft p-2.5 leading-relaxed text-info">
                {t.mockModeNote}
              </p>
            )}

            {missingRows.length > 0 && (
              <div className="space-y-1.5">
                <ul className="space-y-1">
                  {missingRows.map((row) => (
                    <li key={row.key} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-medium text-primary">{row.label}</span>
                      <span className="text-secondary">
                        {missingTemplate[0]}
                        <code className="font-mono text-[11px] text-primary">
                          {row.missing.join(', ')}
                        </code>
                        {missingTemplate[1] ?? ''}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="leading-relaxed text-secondary">{t.envHint}</p>
              </div>
            )}

            {!status.mockMode && missingRows.length === 0 && (
              <p className="leading-relaxed text-secondary">{t.envHint}</p>
            )}

            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary">
                {t.accountsLabel}
              </h3>
              {accounts.length === 0 ? (
                <p className="text-secondary">{t.noAccounts}</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {accounts.map((account) => (
                    <li
                      key={account.id}
                      className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1"
                    >
                      <span className="font-medium text-primary">{account.name}</span>
                      <span className="text-secondary">
                        {account.username || account.externalId}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                          account.status === 'CONNECTED'
                            ? 'border-success-line bg-success-soft text-success'
                            : 'border-line bg-canvas text-secondary'
                        }`}
                      >
                        {account.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Inbox workspace */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {/* Queue */}
        <aside
          aria-label={t.queueLabel}
          className={`min-w-0 w-full lg:w-[300px] lg:shrink-0 xl:w-[330px] 2xl:w-[370px] ${
            selectedId ? 'hidden lg:block' : ''
          }`}
        >
          <div className="bo-card overflow-hidden">
            <div className="space-y-3 border-b border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-sm font-semibold text-primary">{t.queueLabel}</h2>
                <span className="text-[11px] tabular-nums text-secondary">
                  {formatCount(listResult.items.length)}
                </span>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  maxLength={100}
                  className="field-input py-1.5 pl-9 text-xs"
                />
              </div>

              <div
                role="group"
                aria-label={t.channelLabel}
                className="flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  aria-pressed={channelFilter === ''}
                  onClick={() => setChannelFilter('')}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    channelFilter === ''
                      ? 'border-primary bg-primary text-ivory'
                      : 'border-line bg-canvas text-secondary hover:border-line-strong hover:text-primary'
                  }`}
                >
                  {t.allChannels}
                  <span className="tabular-nums opacity-80">{formatCount(countsTotal)}</span>
                </button>
                {channelTabs.map((ch) => {
                  const active = channelFilter === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setChannelFilter(active ? '' : ch)}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-primary bg-primary text-ivory'
                          : 'border-line bg-canvas text-secondary hover:border-line-strong hover:text-primary'
                      }`}
                    >
                      <ChannelGlyph channel={ch} className="h-3 w-3" />
                      {socialChannelLabel(ch, locale)}
                      <span className="tabular-nums opacity-80">
                        {formatCount(channelCounts[ch] ?? 0)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {statusOptions.map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value || 'ALL'}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(opt.value)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-wine bg-wine text-white'
                          : 'border-line bg-canvas text-secondary hover:border-line-strong hover:text-primary'
                      }`}
                    >
                      {opt.label}
                      <span className="tabular-nums opacity-80">{formatCount(opt.count)}</span>
                    </button>
                  );
                })}
              </div>

              <div>
                <button
                  type="button"
                  aria-pressed={awaitingOnly}
                  onClick={() => setAwaitingOnly((v) => !v)}
                  title={t.awaitingReplyHint}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    awaitingOnly
                      ? 'border-wine bg-wine text-white'
                      : 'border-wine/40 bg-canvas text-wine hover:border-wine hover:bg-wine/5'
                  }`}
                >
                  <MessageCircle className="h-3 w-3" aria-hidden="true" />
                  {t.awaitingReply}
                  <span className="tabular-nums opacity-80">{formatCount(awaitingCount)}</span>
                </button>
              </div>

              <div>
                <label htmlFor="social-filter-assignee" className="sr-only">
                  {t.assignedToLabel}
                </label>
                <select
                  id="social-filter-assignee"
                  value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}
                  className="field-input py-1.5 text-xs"
                >
                  <option value="">{t.assigneeAll}</option>
                  <option value="ME">{t.assigneeMe}</option>
                  <option value="UNASSIGNED">{t.assigneeUnassigned}</option>
                  {assignees.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} · {person.role}
                    </option>
                  ))}
                  {assigneeMissingFromList && (
                    <option value={assigneeFilter}>{assigneeFilter}</option>
                  )}
                </select>
              </div>

              {hasActiveFilters && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-secondary">{t.filtersLabel}</span>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-wine hover:text-wine-deep"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    {t.clearFilters}
                  </button>
                </div>
              )}
            </div>

            {listError ? (
              <div
                role="alert"
                className="m-4 space-y-2 border border-error-line bg-error-soft p-3 text-xs text-error"
              >
                <p className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="block font-semibold">{t.errorTitle}</span>
                    {listError}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="btn btn-secondary btn-sm"
                >
                  {dict.actions.retry}
                </button>
              </div>
            ) : listLoading && listResult.items.length === 0 ? (
              <div className="space-y-3 p-4" aria-busy="true" aria-label={t.loading}>
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="space-y-1.5">
                    <div className="h-3.5 w-2/3 animate-pulse bg-surface-strong" />
                    <div className="h-3 w-full animate-pulse bg-surface-strong" />
                    <div className="h-3 w-1/2 animate-pulse bg-surface-strong" />
                  </div>
                ))}
              </div>
            ) : listResult.items.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-secondary">
                {hasActiveFilters ? t.noResults : t.noConversations}
              </p>
            ) : (
              <ul
                className={`max-h-[60vh] divide-y divide-line overflow-y-auto ${
                  listLoading ? 'opacity-70' : ''
                }`}
                aria-busy={listLoading}
                aria-label={t.queueLabel}
              >
                {listResult.items.map((item) => {
                  const selected = item.id === selectedId;
                  const preview = item.lastMessagePreview || item.message;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => selectConversation(item.id)}
                        aria-current={selected ? 'true' : undefined}
                        className={`flex w-full cursor-pointer items-start gap-3 border-l-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-wine ${
                          selected
                            ? 'border-l-wine bg-surface'
                            : 'border-l-transparent hover:bg-surface/70'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${channelBadgeClass(
                            item.channel,
                          )}`}
                        >
                          <ChannelGlyph channel={item.channel} className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-sm font-medium text-primary">
                              {item.customerName}
                            </span>
                            <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-secondary">
                              {formatRelative(item.lastMessageAt ?? item.updatedAt, locale)}
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-secondary">
                            <span className="font-medium">
                              {socialChannelLabel(item.channel, locale)}
                            </span>
                            <StatusPill status={item.status} t={t} />
                            {item.source === 'MANUAL' && <span>{t.sourceManual}</span>}
                            {item.awaitingReply && (
                              <span className="inline-flex items-center rounded-full border border-wine/30 bg-wine/5 px-1.5 py-0.5 text-[10px] font-medium text-wine">
                                {t.awaitingReply}
                              </span>
                            )}
                          </span>
                          <span className="line-clamp-2 block text-xs leading-relaxed text-secondary">
                            {preview}
                          </span>
                          <span className="block truncate text-[11px] text-secondary">
                            {item.assignedToName
                              ? `${t.assignedToLabel}: ${item.assignedToName}`
                              : t.unassigned}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Thread + supporting panels */}
        <div
          ref={threadPaneRef}
          className={`min-w-0 w-full flex-1 scroll-mt-24 ${selectedId ? '' : 'hidden lg:block'}`}
        >
          {!selectedId ? (
            <section className="bo-card hidden min-h-[420px] flex-col items-center justify-center gap-3 p-8 text-center lg:flex">
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface text-secondary">
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="max-w-sm text-sm leading-relaxed text-secondary">
                {t.selectConversation}
              </p>
            </section>
          ) : detailError && !activeDetail ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 border border-error-line bg-error-soft p-5"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-error">{t.errorTitle}</p>
                  <p className="text-xs text-error">{detailError}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={backToQueue} className="btn btn-secondary btn-sm">
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.backToList}
                </button>
                <button
                  type="button"
                  onClick={() => setDetailReloadKey((k) => k + 1)}
                  className="btn btn-secondary btn-sm"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {dict.actions.retry}
                </button>
              </div>
            </div>
          ) : !activeDetail ? (
            <div className="bo-card space-y-4 p-5" aria-busy="true" aria-label={t.loading}>
              <div className="h-6 w-2/5 animate-pulse bg-surface-strong" />
              <div className="h-4 w-3/5 animate-pulse bg-surface-strong" />
              <div className="h-40 w-full animate-pulse bg-surface-strong" />
              <div className="h-20 w-full animate-pulse bg-surface-strong" />
            </div>
          ) : (
            <div className="min-w-0 space-y-5">
              {/* Thread */}
              <article className="bo-card overflow-hidden" aria-label={t.threadLabel}>
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <button
                      type="button"
                      onClick={backToQueue}
                      className="btn btn-ghost btn-sm -ml-2 px-2 lg:hidden"
                      aria-label={t.backToList}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${channelBadgeClass(
                        activeDetail.conversation.channel,
                      )}`}
                    >
                      <ChannelGlyph channel={activeDetail.conversation.channel} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-sans text-base font-semibold text-primary">
                        {activeDetail.conversation.customerName}
                      </h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-secondary">
                        <span className="font-medium">
                          {socialChannelLabel(activeDetail.conversation.channel, locale)}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                            activeDetail.conversation.source === 'META_WEBHOOK'
                              ? 'border-info-line bg-info-soft text-info'
                              : 'border-line bg-surface text-secondary'
                          }`}
                        >
                          {activeDetail.conversation.source === 'META_WEBHOOK'
                            ? t.sourceWebhook
                            : t.sourceManual}
                        </span>
                        {activeDetail.conversation.awaitingReply && (
                          <span className="inline-flex items-center rounded-full border border-wine/30 bg-wine/5 px-1.5 py-0.5 text-[10px] font-medium text-wine">
                            {t.awaitingReply}
                          </span>
                        )}
                        {activeDetail.conversation.customerHandle && (
                          <span className="break-all">
                            {activeDetail.conversation.customerHandle}
                          </span>
                        )}
                        {activeDetail.conversation.accountName && (
                          <span className="truncate">{activeDetail.conversation.accountName}</span>
                        )}
                        {activeDetail.conversation.postUrl && (
                          <a
                            href={activeDetail.conversation.postUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 font-medium text-wine hover:text-wine-deep"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            {t.viewPost}
                          </a>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="social-thread-status"
                        className="text-[11px] font-medium text-secondary"
                      >
                        {t.statusLabel}
                      </label>
                      <select
                        id="social-thread-status"
                        value={activeDetail.conversation.status}
                        disabled={!canUpdate || updating !== null}
                        onChange={(e) =>
                          void handleStatusChange(e.target.value as SocialConversationStatus)
                        }
                        className="field-input w-auto py-1 text-xs"
                      >
                        {SOCIAL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {statusLabel(s, t)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {canAssign ? (
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="social-thread-assignee"
                          className="text-[11px] font-medium text-secondary"
                        >
                          {t.assignedToLabel}
                        </label>
                        <select
                          id="social-thread-assignee"
                          value={activeDetail.conversation.assignedTo ?? ''}
                          disabled={updating !== null}
                          onChange={(e) => void handleAssignChange(e.target.value)}
                          className="field-input w-auto max-w-[190px] py-1 text-xs"
                        >
                          <option value="">{t.unassigned}</option>
                          {assignees.map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name} · {person.role}
                            </option>
                          ))}
                          {assigneeOptionMissing && activeDetail.conversation.assignedTo && (
                            <option value={activeDetail.conversation.assignedTo}>
                              {activeDetail.conversation.assignedToName ||
                                activeDetail.conversation.assignedTo}
                            </option>
                          )}
                        </select>
                      </div>
                    ) : (
                      <span className="text-[11px] text-secondary">
                        {t.assignedToLabel}:{' '}
                        <span className="font-medium text-primary">
                          {activeDetail.conversation.assignedToName || t.unassigned}
                        </span>
                      </span>
                    )}

                    {updating && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-secondary">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        {t.updating}
                      </span>
                    )}
                  </div>
                </header>

                {banner && (
                  <div
                    role={banner.tone === 'error' ? 'alert' : 'status'}
                    className={`mx-4 mt-4 flex items-start gap-2.5 border p-3 text-xs sm:mx-5 ${noticeToneClass(
                      banner.tone,
                    )}`}
                  >
                    {banner.tone === 'error' ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span className="break-words">{banner.text}</span>
                  </div>
                )}

                {/* Messages */}
                <div
                  ref={threadScrollRef}
                  className="max-h-[52vh] min-h-[150px] overflow-y-auto px-4 py-4 sm:px-5"
                >
                  {activeDetail.messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-secondary">{t.noMessages}</p>
                  ) : (
                    <ol className="space-y-3" aria-label={t.threadLabel}>
                      {activeDetail.messages.map((msg) => (
                        <MessageBubble
                          key={msg.id}
                          msg={msg}
                          locale={locale}
                          t={t}
                          onRetry={
                            canUpdate && msg.direction === 'OUTBOUND' && msg.status === 'FAILED'
                              ? () => void handleRetryMessage(msg.id)
                              : undefined
                          }
                          retrying={retryingMessageId === msg.id}
                          retryDisabled={retryingMessageId !== null && retryingMessageId !== msg.id}
                        />
                      ))}
                    </ol>
                  )}
                </div>

                {/* Composer */}
                <footer className="border-t border-line bg-surface px-4 py-4 sm:px-5">
                  {canUpdate ? (
                    <form onSubmit={handleReply} className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="social-reply"
                          className="text-xs font-semibold text-primary"
                        >
                          {t.replyLabel}
                        </label>
                        <span className="text-[11px] tabular-nums text-secondary">
                          {t.replyCounter
                            .replace('{count}', String(replyDraft.length))
                            .replace('{max}', String(REPLY_MAX))}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="social-template-pick" className="sr-only">
                          {t.templatePickerLabel}
                        </label>
                        <select
                          id="social-template-pick"
                          value={templatePick}
                          onChange={(e) => {
                            const id = e.target.value;
                            setTemplatePick('');
                            const tpl = templates.find((item) => item.id === id);
                            if (tpl) applyTemplate(tpl);
                          }}
                          disabled={templatesLoading || templates.length === 0}
                          aria-label={t.templatePickerLabel}
                          className="field-input w-auto max-w-[220px] py-1 text-xs"
                        >
                          <option value="">
                            {templatesLoading
                              ? t.templatesLoading
                              : templates.length === 0
                                ? t.noTemplates
                                : t.templatePickerPlaceholder}
                          </option>
                          {templates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.title}
                            </option>
                          ))}
                        </select>
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => setTemplatesOpen(true)}
                            className="btn btn-secondary btn-sm"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            {t.manageTemplates}
                          </button>
                        )}
                      </div>
                      <textarea
                        id="social-reply"
                        ref={composerRef}
                        rows={3}
                        maxLength={REPLY_MAX}
                        value={replyDraft}
                        onChange={(e) => {
                          setReplyDraft(e.target.value);
                          setCopiedReply(false);
                        }}
                        placeholder={t.replyPlaceholder}
                        className="field-input resize-y"
                      />
                      <p className="text-[11px] leading-relaxed text-secondary">
                        {metaSendable
                          ? t.replyHintMeta
                          : convIsExternal
                            ? t.replyHintUnconfigured.replace(
                                '{channel}',
                                socialChannelLabel(activeDetail.conversation.channel, locale),
                              )
                            : t.replyHintManual}
                      </p>
                      {metaSendable && (
                        <label className="flex cursor-pointer items-start gap-2 text-xs text-secondary">
                          <input
                            type="checkbox"
                            checked={replyLogOnly}
                            onChange={(e) => setReplyLogOnly(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 accent-wine"
                          />
                          <span>{t.replyLogOnly}</span>
                        </label>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={sendingReply}
                          className="btn btn-primary btn-sm"
                        >
                          {sendingReply ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {sendingReply
                            ? t.sendingReply
                            : sendViaMeta
                              ? t.sendReply
                              : t.recordReply}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyReply()}
                          className="btn btn-secondary btn-sm"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          {copiedReply ? t.copiedReply : t.copyReply}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="flex items-start gap-2 text-xs leading-relaxed text-secondary">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t.readOnlyHint}
                    </p>
                  )}
                </footer>
              </article>

              {/* Product lookup */}
              <ProductLookupPanel
                key={activeDetail.conversation.id}
                session={session}
                locale={locale}
                t={t}
                dict={dict}
                formatPrice={formatPrice}
                formatCount={formatCount}
                outlets={outlets}
                activeOutletId={activeOutletId}
                channel={activeDetail.conversation.channel}
                onUseReply={handleUseReply}
                onCreateOrder={handleCreateOrder}
              />

              {/* Internal notes */}
              <section className="bo-card" aria-labelledby="social-notes-title">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <StickyNote className="h-3.5 w-3.5 text-gold-deep" aria-hidden="true" />
                    <h2
                      id="social-notes-title"
                      className="font-sans text-sm font-semibold text-primary"
                    >
                      {t.notesLabel}
                    </h2>
                  </div>
                  <span className="text-[11px] text-secondary">{t.notesHint}</span>
                </header>
                <div className="space-y-3 px-4 py-4 sm:px-5">
                  {activeDetail.notes.length === 0 ? (
                    <p className="text-xs text-secondary">{t.noNotes}</p>
                  ) : (
                    <ul className="space-y-2">
                      {activeDetail.notes.map((note) => (
                        <li
                          key={note.id}
                          className="rounded-lg border border-line bg-surface px-3 py-2.5"
                        >
                          <p className="whitespace-pre-line break-words text-xs leading-relaxed text-primary">
                            {note.note}
                          </p>
                          <p className="mt-1.5 text-[11px] text-secondary">
                            {note.authorName || '—'} ·{' '}
                            <time dateTime={note.createdAt}>
                              {formatDateTime(note.createdAt, locale)}
                            </time>
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {canUpdate && (
                    <form onSubmit={handleAddNote} className="space-y-2 border-t border-line pt-3">
                      <label htmlFor="social-note" className="sr-only">
                        {t.noteLabel}
                      </label>
                      <textarea
                        id="social-note"
                        rows={2}
                        maxLength={NOTE_MAX}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder={t.notesPlaceholder}
                        className="field-input resize-y text-sm"
                      />
                      <button
                        type="submit"
                        disabled={addingNote}
                        className="btn btn-secondary btn-sm"
                      >
                        {addingNote ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {addingNote ? t.addingNote : t.addNote}
                      </button>
                    </form>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      <NewConversationModal
        open={modalOpen}
        session={session}
        locale={locale}
        t={t}
        dict={dict}
        onClose={() => setModalOpen(false)}
        onCreated={(created) => {
          setModalOpen(false);
          setChannelFilter('');
          setStatusFilter('');
          setAssigneeFilter('');
          setAwaitingOnly(false);
          setSearchInput('');
          setQueryFilter('');
          setReloadKey((k) => k + 1);
          setPageNotice({ tone: 'success', text: t.createdConversation });
          if (created.id !== selectedId) {
            setDetail(null);
            setDetailError(null);
            setSelectedId(created.id);
          }
        }}
      />

      <TemplatesModal
        open={templatesOpen}
        session={session}
        locale={locale}
        t={t}
        dict={dict}
        templates={templates}
        loading={templatesLoading}
        loadError={templatesError}
        previewCustomerName={activeDetail?.conversation.customerName ?? ''}
        onClose={() => setTemplatesOpen(false)}
        onChanged={() => setTemplatesReloadKey((k) => k + 1)}
      />
    </div>
  );
}

/* ------------------------------ message bubble ----------------------------- */

function MessageBubble({
  msg,
  locale,
  t,
  onRetry,
  retrying = false,
  retryDisabled = false,
}: {
  msg: SocialMessage;
  locale: Locale;
  t: SocialDict;
  onRetry?: () => void;
  retrying?: boolean;
  retryDisabled?: boolean;
}) {
  const outbound = msg.direction === 'OUTBOUND';
  const attachment = msg.attachmentUrl && /^https?:\/\//i.test(msg.attachmentUrl) ? msg.attachmentUrl : null;
  const badgeClass =
    msg.status === 'FAILED'
      ? 'border-error-line bg-error-soft text-error'
      : msg.status === 'LOGGED'
        ? 'border-line bg-canvas text-secondary'
        : 'border-success-line bg-success-soft text-success';
  const badgeLabel =
    msg.status === 'FAILED'
      ? t.messageFailed
      : msg.status === 'LOGGED'
        ? t.messageLogged
        : t.messageSent;

  return (
    <li className={`flex ${outbound ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[92%] space-y-1 rounded-lg border px-3.5 py-2.5 sm:max-w-[80%] ${
          outbound
            ? 'border-line-strong bg-surface-strong'
            : 'border-line bg-surface'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-secondary">
          <span className="font-medium text-primary">
            {outbound ? msg.authorName || t.replyLabel : msg.senderName || t.customerLabel}
          </span>
          <time dateTime={msg.createdAt} className="tabular-nums">
            {formatDateTime(msg.createdAt, locale)}
          </time>
        </div>
        {msg.body && (
          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-primary">
            {msg.body}
          </p>
        )}
        {attachment && (
          <a
            href={attachment}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-xs font-medium text-wine hover:text-wine-deep"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            {t.viewAttachment}
          </a>
        )}
        {outbound && (
          <div className="space-y-1">
            <span
              className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
            >
              {badgeLabel}
            </span>
            {msg.status === 'FAILED' && (msg.errorMessage || onRetry) && (
              <div className="flex flex-wrap items-center gap-2">
                {msg.errorMessage && (
                  <p className="break-words text-[11px] leading-relaxed text-error">
                    {msg.errorMessage}
                  </p>
                )}
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    disabled={retrying || retryDisabled}
                    className="btn btn-secondary btn-sm"
                  >
                    {retrying ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    )}
                    {retrying ? t.retryingSend : t.retrySend}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/* ----------------------------- product lookup ----------------------------- */

interface ProductLookupPanelProps {
  session: AuthContext;
  locale: Locale;
  t: SocialDict;
  dict: LocaleDict;
  formatPrice: (poisha: Poisha) => string;
  formatCount: (count: number) => string;
  outlets: Outlet[];
  activeOutletId: string;
  channel: SocialChannel;
  onUseReply: (text: string) => void;
  onCreateOrder: (product: SocialProductMatch) => void;
}

function ProductLookupPanel({
  session,
  locale,
  t,
  dict,
  formatPrice,
  formatCount,
  outlets,
  activeOutletId,
  channel,
  onUseReply,
  onCreateOrder,
}: ProductLookupPanelProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SocialProductMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const outletName = (outlet: Outlet) => (locale === 'bn' ? outlet.nameBn : outlet.nameEn);
  const outletFilter = activeOutletId && activeOutletId !== 'ALL' ? activeOutletId : null;

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (searching) return;
    const q = query.trim();
    if (q.length < 2) {
      setError(t.productMinChars);
      setResults([]);
      setSearched(false);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const rows = await repositories.socialInbox.searchProducts(session, q, {
        locale,
        limit: PRODUCT_LIMIT,
        channel,
      });
      setResults(rows);
      setSearched(true);
    } catch (err) {
      setError(friendlyError(err, t.productSearchError));
      setResults([]);
      setSearched(false);
    } finally {
      setSearching(false);
    }
  };

  const handleCopyLink = async (product: SocialProductMatch) => {
    const ok = await copyText(product.productUrl);
    if (!ok) {
      setError(t.copyFailed);
      return;
    }
    setCopiedId(product.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === product.id ? null : prev)), 2200);
  };

  return (
    <section className="bo-card" aria-labelledby="social-products-title">
      <header className="border-b border-line px-4 py-3 sm:px-5">
        <h2 id="social-products-title" className="font-sans text-sm font-semibold text-primary">
          {t.productPanelTitle}
        </h2>
        <p className="mt-0.5 text-[11px] leading-relaxed text-secondary">
          {t.productPanelHint}
        </p>
      </header>
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <form onSubmit={handleSearch} className="flex flex-wrap gap-2 sm:flex-nowrap">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.productSearchPlaceholder}
              aria-label={t.productSearchPlaceholder}
              maxLength={80}
              className="field-input py-1.5 pl-9 text-xs"
            />
          </div>
          <button type="submit" disabled={searching} className="btn btn-secondary btn-sm shrink-0">
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t.productSearch}
          </button>
        </form>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-xs text-error">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {searched && !searching && results.length === 0 && !error && (
          <p className="text-xs text-secondary">{t.productNoResults}</p>
        )}

        {results.length > 0 && (
          <ul className="grid gap-3 xl:grid-cols-2">
            {results.map((product) => {
              const image = safeImageUrl(product.imageUrl);
              const displayName =
                locale === 'bn' && product.nameBn ? product.nameBn : product.nameEn;
              const stockOf = (variant: SocialProductMatch['variants'][number]) =>
                outletFilter
                  ? variant.availableByOutlet[outletFilter] ?? 0
                  : variant.totalAvailable;
              const sortedVariants = [...product.variants].sort(
                (a, b) =>
                  stockOf(b) - stockOf(a) ||
                  b.totalAvailable - a.totalAvailable ||
                  a.sku.localeCompare(b.sku),
              );
              const visibleVariants = sortedVariants.slice(0, 3);
              const extraVariants = sortedVariants.slice(3);
              const variantRow = (variant: SocialProductMatch['variants'][number]) => {
                const outletStock = outlets
                  .map((outlet) => {
                    const qty = variant.availableByOutlet[outlet.id] ?? 0;
                    return qty > 0 ? `${outletName(outlet)} ${formatCount(qty)}` : null;
                  })
                  .filter((entry): entry is string => Boolean(entry));
                const stock = stockOf(variant);
                return (
                  <li key={variant.id} className="flex items-start justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="break-words">
                        <span className="font-mono text-secondary">{variant.sku}</span>
                        <span className="text-primary">
                          {' '}
                          · {variant.color}/{variant.size}
                        </span>
                      </p>
                      {outletStock.length > 0 && (
                        <p className="text-[10px] leading-relaxed text-secondary">
                          {t.productStockByOutlet}: {outletStock.join(' · ')}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 font-medium tabular-nums ${
                        stock > 0 ? 'text-success' : 'text-muted'
                      }`}
                    >
                      {formatCount(stock)}
                    </span>
                  </li>
                );
              };

              return (
                <li
                  key={product.id}
                  className="space-y-2.5 rounded-lg border border-line bg-canvas p-3"
                >
                  <div className="flex items-start gap-2.5">
                    {image && (
                      <img
                        src={image}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        onLoad={(e) => {
                          e.currentTarget.style.display = '';
                        }}
                        className="h-14 w-12 shrink-0 rounded border border-line object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-primary">
                        {displayName}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold tabular-nums text-primary">
                          {formatPrice(product.pricePoisha)}
                        </span>
                        <span
                          className={`font-medium ${
                            product.totalAvailable > 0 ? 'text-success' : 'text-error'
                          }`}
                        >
                          {product.totalAvailable > 0
                            ? t.productInStock.replace(
                                '{count}',
                                formatCount(product.totalAvailable),
                              )
                            : t.productOutOfStock}
                        </span>
                      </p>
                      {(product.sizes.length > 0 || product.colors.length > 0) && (
                        <p className="mt-1 text-[11px] leading-relaxed text-secondary">
                          {product.sizes.length > 0 && (
                            <>
                              {t.productSizes}: {product.sizes.join(', ')}
                            </>
                          )}
                          {product.sizes.length > 0 && product.colors.length > 0 && ' · '}
                          {product.colors.length > 0 && (
                            <>
                              {t.productColors}: {product.colors.join(', ')}
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  {sortedVariants.length > 0 && (
                    <ul className="space-y-1.5 rounded-md border border-line bg-surface px-2.5 py-2">
                      {visibleVariants.map(variantRow)}
                      {extraVariants.length > 0 && (
                        <li>
                          <details className="group">
                            <summary className="cursor-pointer list-none text-[11px] font-medium text-wine hover:text-wine-deep">
                              {t.moreVariants.replace('{count}', String(extraVariants.length))}
                            </summary>
                            <ul className="mt-1.5 space-y-1.5">{extraVariants.map(variantRow)}</ul>
                          </details>
                        </li>
                      )}
                    </ul>
                  )}

                  <div className="flex items-start gap-2 rounded-md border border-line bg-surface px-2.5 py-2 text-[11px] leading-relaxed text-secondary">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-deep" aria-hidden="true" />
                    <p className="whitespace-pre-line break-words">{product.suggestedReply}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCreateOrder(product)}
                      className="btn btn-primary btn-sm"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.createOrder}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseReply(product.suggestedReply)}
                      className="btn btn-secondary btn-sm"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.useReply}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink(product)}
                      className="btn btn-ghost btn-sm"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {copiedId === product.id ? dict.actions.linkCopied : dict.actions.copyLink}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ------------------------- new conversation modal ------------------------- */

interface NewConversationModalProps {
  open: boolean;
  session: AuthContext;
  locale: Locale;
  t: SocialDict;
  dict: LocaleDict;
  onClose: () => void;
  onCreated: (created: SocialConversation) => void;
}

const EMPTY_DRAFT: SocialCreateConversationInput = {
  channel: 'MESSENGER',
  customerName: '',
  subject: '',
  message: '',
  postUrl: '',
};

function NewConversationModal({
  open,
  session,
  locale,
  t,
  dict,
  onClose,
  onCreated,
}: NewConversationModalProps) {
  const [draft, setDraft] = useState<SocialCreateConversationInput>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(EMPTY_DRAFT);
    setError(null);
    setSaving(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const customerName = draft.customerName.trim();
    const subject = draft.subject.trim();
    const message = draft.message.trim();
    const postUrl = draft.postUrl?.trim() ?? '';
    if (customerName.length < 2 || subject.length < 2 || !message) {
      setError(dict.trust.messageErrorGeneric);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await repositories.socialInbox.createConversation(session, {
        channel: draft.channel,
        customerName,
        subject,
        message,
        ...(postUrl ? { postUrl } : {}),
      });
      onCreated(created);
    } catch (err) {
      setError(friendlyError(err, t.createError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-new-title"
      onClick={onClose}
    >
      <div
        className="my-8 w-full max-w-lg space-y-5 rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 id="social-new-title" className="font-sans text-lg font-semibold text-primary">
              {t.newTitle}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-secondary">{t.newSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label={t.cancel}
            className="btn btn-ghost btn-sm shrink-0 px-2"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border border-error-line bg-error-soft p-3 text-xs text-error"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="social-new-channel" className="field-label">
                {t.fieldChannel}
              </label>
              <select
                id="social-new-channel"
                value={draft.channel}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, channel: e.target.value as SocialChannel }))
                }
                className="field-input"
              >
                {SOCIAL_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {socialChannelLabel(ch, locale)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="social-new-customer" className="field-label">
                {t.fieldCustomer}
              </label>
              <input
                id="social-new-customer"
                type="text"
                required
                minLength={2}
                maxLength={NAME_MAX}
                autoFocus
                value={draft.customerName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customerName: e.target.value }))
                }
                className="field-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="social-new-subject" className="field-label">
              {t.fieldSubject}
            </label>
            <input
              id="social-new-subject"
              type="text"
              required
              minLength={2}
              maxLength={SUBJECT_MAX}
              value={draft.subject}
              onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="social-new-post" className="field-label">
              {t.fieldPostUrl}
            </label>
            <input
              id="social-new-post"
              type="url"
              maxLength={POST_URL_MAX}
              pattern="https://.*"
              placeholder={t.postUrlPlaceholder}
              value={draft.postUrl ?? ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, postUrl: e.target.value }))}
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="social-new-message" className="field-label">
              {t.fieldMessage}
            </label>
            <textarea
              id="social-new-message"
              required
              rows={4}
              maxLength={CREATE_MESSAGE_MAX}
              value={draft.message}
              onChange={(e) => setDraft((prev) => ({ ...prev, message: e.target.value }))}
              className="field-input resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn btn-secondary btn-sm"
            >
              {t.cancel}
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saving ? t.creatingConversation : t.createConversation}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------------------------- templates modal ----------------------------- */

interface TemplatesModalProps {
  open: boolean;
  session: AuthContext;
  locale: Locale;
  t: SocialDict;
  dict: LocaleDict;
  templates: SocialCannedReply[];
  loading: boolean;
  loadError: string | null;
  previewCustomerName: string;
  onClose: () => void;
  onChanged: () => void;
}

function TemplatesModal({
  open,
  session,
  locale,
  t,
  dict,
  templates,
  loading,
  loadError,
  previewCustomerName,
  onClose,
  onChanged,
}: TemplatesModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const busy = saving || deletingId !== null;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setFormError(null);
  };

  useEffect(() => {
    if (!open) return;
    setEditingId(null);
    setTitle('');
    setBody('');
    setSaving(false);
    setDeletingId(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setNote(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const startEdit = (tpl: SocialCannedReply) => {
    setEditingId(tpl.id);
    setTitle(tpl.title);
    setBody(tpl.body);
    setFormError(null);
    setNote(null);
    setConfirmDeleteId(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const nextTitle = title.trim();
    const nextBody = body.trim();
    if (!nextTitle || !nextBody) {
      setFormError(t.templateRequired);
      return;
    }
    if (nextTitle.length > TEMPLATE_TITLE_MAX || nextBody.length > TEMPLATE_BODY_MAX) {
      setFormError(t.templateRequired);
      return;
    }
    setSaving(true);
    setFormError(null);
    setNote(null);
    try {
      if (editingId) {
        await repositories.socialInbox.updateTemplate(session, editingId, {
          title: nextTitle,
          body: nextBody,
        });
        setNote(t.templateUpdated);
      } else {
        await repositories.socialInbox.createTemplate(session, {
          title: nextTitle,
          body: nextBody,
        });
        setNote(t.templateCreated);
      }
      resetForm();
      onChanged();
    } catch (err) {
      setFormError(friendlyError(err, t.templateError));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setDeletingId(id);
    setFormError(null);
    setNote(null);
    try {
      await repositories.socialInbox.deleteTemplate(session, id);
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
      setNote(t.templateDeleted);
      onChanged();
    } catch (err) {
      setFormError(friendlyError(err, t.templateDeleteError));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-templates-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="my-8 w-full max-w-2xl space-y-5 rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2
              id="social-templates-title"
              className="font-sans text-lg font-semibold text-primary"
            >
              {t.templatesTitle}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-secondary">{t.templatesHint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t.close}
            className="btn btn-ghost btn-sm shrink-0 px-2"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {note && (
          <div
            role="status"
            className="flex items-start gap-2.5 border border-success-line bg-success-soft p-3 text-xs text-success"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{note}</span>
          </div>
        )}
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border border-error-line bg-error-soft p-3 text-xs text-error"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{formError}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label htmlFor="social-tpl-title" className="field-label">
              {t.templateTitleLabel}
            </label>
            <input
              id="social-tpl-title"
              type="text"
              maxLength={TEMPLATE_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.templateTitlePlaceholder}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="social-tpl-body" className="field-label">
              {t.templateBodyLabel}
            </label>
            <textarea
              id="social-tpl-body"
              rows={3}
              maxLength={TEMPLATE_BODY_MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t.templateBodyPlaceholder}
              className="field-input resize-y"
            />
            <p className="mt-1 text-right text-[11px] tabular-nums text-secondary">
              {body.length} / {TEMPLATE_BODY_MAX}
            </p>
          </div>
          <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-secondary">
                {t.templateVariablesHint}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SOCIAL_TEMPLATE_VARIABLES.map((variable) => (
                <button
                  key={variable}
                  type="button"
                  title={t.templateInsertVariable}
                  disabled={busy}
                  onClick={() =>
                    setBody((prev) => {
                      const token = SOCIAL_TEMPLATE_VARIABLE_LABELS[variable];
                      const base = prev.trimEnd();
                      const next = base ? `${base} ${token}` : token;
                      return next.slice(0, TEMPLATE_BODY_MAX);
                    })
                  }
                  className="cursor-pointer rounded-full border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] text-secondary transition-colors hover:border-wine hover:text-wine disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {SOCIAL_TEMPLATE_VARIABLE_LABELS[variable]}
                </button>
              ))}
            </div>
            {hasSocialTemplateVariables(body) && (
              <div className="border-t border-line pt-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-secondary">
                  {t.templatePreview}
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-xs leading-relaxed text-primary">
                  {resolveSocialTemplate(body, {
                    customerName: previewCustomerName,
                    agentName: session.user.name,
                    storeName: 'Alpona',
                  })}
                </p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : editingId ? (
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saving
                ? t.templateSaving
                : editingId
                  ? t.templateSaveChanges
                  : t.templateSave}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                disabled={busy}
                className="btn btn-secondary btn-sm"
              >
                {t.templateCancelEdit}
              </button>
            )}
          </div>
        </form>

        <div className="space-y-2 border-t border-line pt-4">
          {loading && templates.length === 0 ? (
            <p className="flex items-center gap-2 text-xs text-secondary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t.templatesLoading}
            </p>
          ) : loadError && templates.length === 0 ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border border-error-line bg-error-soft p-3 text-xs text-error"
            >
              <span className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {loadError}
              </span>
              <button type="button" onClick={onChanged} className="btn btn-secondary btn-sm">
                {dict.actions.retry}
              </button>
            </div>
          ) : templates.length === 0 ? (
            <p className="py-4 text-center text-xs text-secondary">{t.noTemplates}</p>
          ) : (
            <ul className="max-h-[40vh] space-y-2 overflow-y-auto pr-1">
              {templates.map((tpl) => {
                const editing = editingId === tpl.id;
                const confirming = confirmDeleteId === tpl.id;
                return (
                  <li
                    key={tpl.id}
                    className={`rounded-lg border px-3 py-2.5 ${
                      editing ? 'border-wine/50 bg-surface' : 'border-line bg-surface'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium text-primary">{tpl.title}</p>
                        <p className="whitespace-pre-line break-words text-xs leading-relaxed text-secondary">
                          {tpl.body}
                        </p>
                        <p className="text-[11px] text-secondary">
                          {tpl.createdByName || '—'} ·{' '}
                          <time dateTime={tpl.updatedAt}>
                            {formatDateTime(tpl.updatedAt, locale)}
                          </time>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {confirming ? (
                          <>
                            <span className="text-[11px] text-error">
                              {t.templateDeleteConfirm}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDelete(tpl.id)}
                              disabled={busy}
                              className="btn btn-primary btn-sm"
                            >
                              {deletingId === tpl.id ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {t.templateDelete}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={busy}
                              className="btn btn-secondary btn-sm"
                            >
                              {t.templateCancelEdit}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(tpl)}
                              disabled={busy}
                              className="btn btn-secondary btn-sm"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.templateEdit}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(tpl.id);
                                setNote(null);
                                setFormError(null);
                              }}
                              disabled={busy}
                              className="btn btn-ghost btn-sm text-error"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.templateDelete}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
