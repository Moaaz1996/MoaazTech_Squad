'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';

import { errorReference, withReference } from '@/lib/error-reference';
import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';
import { subscribeLive, type LiveStatus } from '@/lib/realtime-client';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { ChatComposer } from './chat-composer';
import type { CloudFiles } from './cloud-files';
import {
  isFinal,
  type AgentRefView,
  type ChatAgent,
  type MessageView,
  type PageView,
  type RoutingNoticeView,
  type SendAccepted,
  type SkillView,
  type ThreadView,
} from './chat-types';
import { FormMessage } from './form-message';
import { AppCard, useAppCards } from './app-cards';
import { DayCard, useDayCards } from './day-cards';
import { KnowledgeQuestions, RatingControls, SourcesList } from './message-extras';
import { MessageText } from './message-text';
import type { UploadNoticeInfo } from './upload-notice';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { AgentAvatar, AvatarGroup, type AgentIdentity } from './ui/agent-avatar';
import { agentColour } from './ui/agent-colour';
import { Button } from './ui/button';
import { bubbleClasses, TypingDots } from './ui/chat-bubble';
import { Chip, chipClasses } from './ui/chip';
import { Dialog, useConfirm } from './ui/dialog';
import { CHECK, INPUT_INLINE, LINK } from './ui/field';
import { Icon } from './ui/icons';
import { useToast, useUndo } from './ui/toast';
import { announceTrashChange } from './trash-events';
import { useAppPath } from './use-app-path';

/** ~85 reads a minute while replies run, within API-040's 120/min (fallback when live updates fail). */
const POLL_MS = 700;
/** With live updates (ADR-017) a slow refresh is the safety net only. */
const LIVE_POLL_MS = 5_000;
/** Supabase Realtime for the browser; both are public values inlined at build time. */
const REALTIME_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const REALTIME_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
/** Stop polling when nothing has changed for this long and nothing is streaming. */
const IDLE_MS = 15_000;
const PAGE = 100;

/** The shell's top-bar slot is part of the layout and never changes while a thread is open. */
const noSubscription = () => () => undefined;

/** Remembers when the conversation last changed (for the idle stop of polling). */
function markChanged(ref: { current: number }): void {
  ref.current = performance.now();
}

interface PendingTurn {
  expected: number;
  stop: boolean;
}

interface Draft {
  content: string;
  discuss: boolean;
  documentIds?: string[];
  agentIds?: string[];
  confirmToken?: string;
  skill?: { agentId: string; key: string };
}

/**
 * One conversation (US-013..017, US-004, US-051, US-053): messages, live replies, Stop, Retry, routing notices,
 * the >4-agents confirmation and the agent picker. Live text arrives over Supabase Realtime Broadcast with the
 * API-044 token (TD-017); API-040 is polled slowly as a safety net, and every 0.7 s when the live channel is
 * not available (ADR-017 fallback).
 */
export function ThreadViewScreen({
  initialThread,
  initialMessages,
  agents,
  skills,
  uploadNotice,
  cloud,
  initialText,
}: {
  initialThread: ThreadView;
  initialMessages: PageView<MessageView>;
  agents: ChatAgent[];
  skills: SkillView[];
  uploadNotice: UploadNoticeInfo | null;
  cloud: CloudFiles;
  initialText?: string;
}) {
  const t = useTranslations('chat');
  const isAdmin = useIsAdmin();
  const tu = useTranslations('ui');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const path = useAppPath();
  const [thread, setThread] = useState(initialThread);
  const [messages, setMessages] = useState<MessageView[]>(() => [...initialMessages.items].reverse());
  const [olderCursor, setOlderCursor] = useState(initialMessages.nextCursor);
  const [pending, setPending] = useState<Record<string, PendingTurn>>({});
  const [notices, setNotices] = useState<RoutingNoticeView[]>([]);
  const [message, setMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
    aiLink?: 'aiGuideLink' | 'aiNoticeLink' | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  /** DEF-035: bumped on every accepted message so the composer empties its box on every send path. */
  const [sentCount, setSentCount] = useState(0);
  const [confirm, setConfirm] = useState<{ draft: Draft; count: number; agents: AgentRefView[] } | null>(
    null,
  );
  const [picker, setPicker] = useState<{ draft: Draft; selected: string[]; error: boolean } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>('failed');
  /** Text received live per streaming message (shown while longer than the stored text). */
  const [liveText, setLiveText] = useState<Record<string, string>>({});
  const lastChange = useRef(0);
  const knownIds = useRef(new Set<string>());
  /** DEV-123: messages present when the thread opened (or loaded as older) do not animate; new ones do. */
  const [seenAtOpen, setSeenAtOpen] = useState<ReadonlySet<string>>(
    () => new Set(initialMessages.items.map((m) => m.id)),
  );
  const [confirmAction, confirmElement] = useConfirm();
  const toast = useToast();
  const undo = useUndo();
  // Phone top bar (design-system.md §7.2): the shell leaves a slot for the thread title and its agents.
  const topbar = useSyncExternalStore(
    noSubscription,
    () => document.getElementById('topbar-context'),
    () => null,
  );

  const streaming = messages.some((m) => !isFinal(m));
  const shownText = (m: MessageView): string => {
    const live = liveText[m.id];
    return live && !isFinal(m) && live.length > m.content.length ? live : m.content;
  };
  const active = Object.keys(pending).length > 0 || streaming;

  const refresh = useCallback(async () => {
    const res = await api<PageView<MessageView>>(locale, `/threads/${thread.id}/messages?limit=${PAGE}`);
    if (!res.ok) return;
    const latest = [...res.data.items].reverse();
    setMessages((prev) => {
      const oldest = latest[0];
      const keep = oldest
        ? prev.filter((m) => m.createdAt < oldest.createdAt && !latest.some((l) => l.id === m.id))
        : prev;
      const next = [...keep, ...latest];
      if (JSON.stringify(next) !== JSON.stringify(prev)) markChanged(lastChange);
      return next;
    });
    // Stored text caught up with (or finished after) what arrived live: drop the live copy.
    setLiveText((prev) => {
      const left = Object.fromEntries(
        Object.entries(prev).filter(([id, text]) => {
          const stored = latest.find((m) => m.id === id);
          return stored ? !isFinal(stored) && stored.content.length < text.length : true;
        }),
      );
      return Object.keys(left).length === Object.keys(prev).length ? prev : left;
    });
  }, [locale, thread.id]);

  useEffect(() => {
    knownIds.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  // TD-017: live reply text over Realtime; any failure falls back to fast polling.
  useEffect(() => {
    if (!REALTIME_URL || !REALTIME_KEY) return;
    let subscription: { close(): Promise<void> } | null = null;
    let cancelled = false;
    void subscribeLive({
      url: REALTIME_URL,
      apikey: REALTIME_KEY,
      topic: `thread:${thread.id}`,
      token: async () => {
        const res = await api<{ token: string }>(locale, '/realtime/token', { method: 'POST' });
        if (!res.ok) throw new Error(res.problem.code);
        return res.data.token;
      },
      onStatus: (status) => {
        if (!cancelled) setLiveStatus(status);
      },
      onEvent: (event, payload) => {
        if (cancelled) return;
        markChanged(lastChange);
        if (
          event === 'message.delta' &&
          typeof payload.messageId === 'string' &&
          typeof payload.text === 'string'
        ) {
          const id = payload.messageId;
          const delta = payload.text;
          const known = knownIds.current.has(id);
          setLiveText((prev) => {
            const base = prev[id] ?? '';
            return { ...prev, [id]: base + delta };
          });
          if (!known) void refresh();
        } else {
          void refresh();
        }
      },
    })
      .then((sub) => {
        if (cancelled) void sub.close();
        else subscription = sub;
      })
      .catch(() => setLiveStatus('failed'));
    return () => {
      cancelled = true;
      void subscription?.close();
    };
  }, [locale, thread.id, refresh]);

  const appCards = useAppCards(
    thread.id,
    messages.filter((m) => m.authorType === 'agent' && isFinal(m)).length,
  );
  const dayCards = useDayCards(
    thread.id,
    messages.filter((m) => m.authorType === 'agent' && isFinal(m)).length,
  );

  // Finished turns leave the pending list: all expected replies final, or stopped, or idle for a while.
  useEffect(() => {
    setPending((prev) => {
      const next: Record<string, PendingTurn> = {};
      for (const [turnId, p] of Object.entries(prev)) {
        const own = messages.filter((m) => m.turnId === turnId);
        const replies = own.filter((m) => m.authorType === 'agent');
        const cancelled = own.some((m) => m.authorType === 'owner' && m.status === 'stopped');
        const allFinal = own.every(isFinal);
        const done =
          cancelled ||
          (allFinal && replies.length >= p.expected) ||
          (allFinal && p.stop && replies.length > 0) ||
          (allFinal && performance.now() - lastChange.current > IDLE_MS);
        if (!done) next[turnId] = p;
      }
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [messages]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void refresh(), liveStatus === 'live' ? LIVE_POLL_MS : POLL_MS);
    return () => clearInterval(timer);
  }, [active, refresh, liveStatus]);

  async function send(draft: Draft): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    const res = await api<SendAccepted>(locale, `/threads/${thread.id}/messages`, {
      method: 'POST',
      body: draft,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    setBusy(false);
    if (res.ok) {
      const discussing = draft.discuss && res.data.addressees.length >= 2;
      const expected = res.data.addressees.length * (discussing ? 2 : 1) + (discussing ? 1 : 0);
      markChanged(lastChange);
      setSentCount((n) => n + 1);
      setPending((p) => ({ ...p, [res.data.turnId]: { expected, stop: false } }));
      setNotices(res.data.notices);
      setConfirm(null);
      setPicker(null);
      if (!thread.title)
        setThread((th) => ({ ...th, title: draft.content.replace(/\s+/gu, ' ').trim().slice(0, 80) }));
      await refresh();
      return true;
    }
    const p = res.problem;
    if (p.code === 'CONFIRMATION_REQUIRED' && p.confirmToken) {
      setConfirm({
        draft: { ...draft, confirmToken: p.confirmToken },
        count: p.count ?? p.agents?.length ?? 0,
        agents: p.agents ?? [],
      });
      return false;
    }
    if (p.code === 'ROUTING_PICKER_REQUIRED') {
      setPicker({ draft, selected: [], error: false });
      return false;
    }
    setNotices(p.notices ?? []);
    setMessage({
      kind: 'error',
      text: p.code === 'MESSAGE_TOO_LONG' ? `${p.title} ${t('tooLongHint')}` : p.title,
      aiLink:
        p.code === 'NO_AI_CONNECTION'
          ? 'aiGuideLink'
          : p.code === 'TRANSFER_NOTICE_REQUIRED'
            ? 'aiNoticeLink'
            : null,
    });
    return false;
  }

  async function stop() {
    const turnId = Object.keys(pending)[0] ?? [...messages].reverse().find((m) => !isFinal(m))?.turnId;
    if (!turnId) return;
    setPending((p) => ({ ...p, [turnId]: { expected: p[turnId]?.expected ?? 1, stop: true } }));
    const res = await api(locale, `/threads/${thread.id}/turns/${turnId}/stop`, { method: 'POST' });
    if (!res.ok && res.problem.code !== 'TURN_NOT_RUNNING')
      setMessage({ kind: 'error', text: res.problem.title });
    await refresh();
  }

  async function retry(m: MessageView) {
    const res = await api<{ id: string }>(locale, `/messages/${m.id}/retry`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok) {
      setMessage({ kind: 'error', text: res.problem.title });
      return;
    }
    markChanged(lastChange);
    setPending((p) => ({ ...p, [res.data.id]: { expected: 1, stop: false } }));
    await refresh();
  }

  async function enable(agentId: string, name: string) {
    const res = await api(locale, `/agents/${agentId}`, { method: 'PATCH', body: { enabled: true } });
    if (res.ok) {
      setNotices((n) =>
        n.filter((x) => x.suggestions?.[0]?.agentId !== agentId || x.code !== 'AGENT_DISABLED'),
      );
      toast(t('enabledAgent', { name }));
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function patchThread(body: Record<string, unknown>) {
    const res = await api<ThreadView>(locale, `/threads/${thread.id}`, { method: 'PATCH', body });
    if (res.ok) setThread(res.data);
    else setMessage({ kind: 'error', text: res.problem.title });
    return res.ok;
  }

  async function trash() {
    const ok = await confirmAction({
      title: t('delete'),
      description: t('deleteConfirm'),
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    const id = thread.id;
    const res = await api(locale, `/threads/${id}`, { method: 'DELETE' });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    router.push(path('/chat'));
    // CR-012 (RULE-079, ADR-021): Undo restores the conversation with API-039 (attachments come back with it).
    undo({
      text: tu('movedToTrash'),
      focusId: 'chat-title',
      onUndo: async () => {
        const back = await api(locale, `/threads/${id}/restore`, { method: 'POST' });
        if (back.ok) toast(t('restored'));
        else toast(back.problem.title, 'error');
        announceTrashChange();
      },
    });
  }

  async function togglePin() {
    // CR-012 (RULE-080): at most 10 pins; PIN_LIMIT_REACHED is shown next to the conversation.
    const pin = !thread.pinned;
    const res = await api<ThreadView>(locale, `/threads/${thread.id}`, {
      method: 'PATCH',
      body: { pinned: pin },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setThread(res.data);
    setMessage(null);
    toast(pin ? t('pinnedToast') : t('unpinnedToast'));
  }

  async function loadEarlier() {
    if (!olderCursor) return;
    const res = await api<PageView<MessageView>>(
      locale,
      `/threads/${thread.id}/messages?limit=${PAGE}&cursor=${olderCursor}`,
    );
    if (!res.ok) return;
    setSeenAtOpen((seen) => new Set([...seen, ...res.data.items.map((m) => m.id)]));
    setMessages((prev) => [...[...res.data.items].reverse(), ...prev]);
    setOlderCursor(res.data.nextCursor);
  }

  const agentById = new Map(agents.map((a) => [a.id, a]));
  const role = (id: string | undefined) => {
    const a = id ? agentById.get(id) : undefined;
    return a ? (locale === 'ar' ? a.roleAr : a.roleEn) : '';
  };
  const identity = (ref: AgentRefView): AgentIdentity => ({
    id: ref.agentId,
    slug: agentById.get(ref.agentId)?.slug ?? null,
    colour: agentById.get(ref.agentId)?.colour ?? null,
    name: ref.name,
  });
  const time = (iso: string) => format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' });
  // The agents taking part (design-system.md §7.2, §8 avatar group): every agent that replied, in order.
  const participants = useMemo(() => {
    const seen = new Map<string, AgentRefView>();
    for (const m of messages) if (m.agent && !seen.has(m.agent.agentId)) seen.set(m.agent.agentId, m.agent);
    for (const a of thread.lastAddressees ?? []) if (!seen.has(a.agentId)) seen.set(a.agentId, a);
    return [...seen.values()];
  }, [messages, thread.lastAddressees]);
  const participantsLabel = t('participants', {
    names: participants.map((a) => a.name).join(locale === 'ar' ? '، ' : ', '),
  });
  const title = thread.title || t('untitled');

  return (
    <section aria-labelledby="thread-title" className="flex min-w-0 flex-col">
      {topbar
        ? createPortal(
            <span className="flex min-w-0 flex-1 items-center gap-2" data-testid="topbar-thread">
              <span aria-hidden="true" className="min-w-0 truncate font-display font-semibold" dir="auto">
                {title}
              </span>
              {participants.length > 0 ? (
                <span className="ms-auto shrink-0">
                  <AvatarGroup agents={participants.map(identity)} label={participantsLabel} max={3} />
                </span>
              ) : null}
            </span>,
            topbar,
          )
        : null}
      <Link
        href={path('/chat')}
        className="inline-flex items-center gap-1 self-start rounded-chip text-sm font-medium text-accent hover:underline"
      >
        <Icon name="arrowBack" size={16} className="rtl:-scale-x-100" />
        {t('backToList')}
      </Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        {renaming ? (
          <form
            {...nonCredentialFormProps}
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const value = String(new FormData(e.currentTarget).get('title') ?? '').trim();
              if (value) void patchThread({ title: value }).then((ok) => ok && setRenaming(false));
            }}
          >
            <label htmlFor="thread-rename" className="sr-only">
              {t('renameLabel')}
            </label>
            <input
              {...nonCredentialInputProps}
              id="thread-rename"
              name="title"
              defaultValue={thread.title}
              maxLength={80}
              dir="auto"
              className={INPUT_INLINE}
            />
            <Button type="submit" size="sm">
              {t('save')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRenaming(false)}>
              {t('cancel')}
            </Button>
          </form>
        ) : (
          <div className="flex min-w-0 items-center gap-3">
            <h1
              id="thread-title"
              className="min-w-0 text-2xl leading-8 font-bold break-words max-lg:sr-only sm:text-[28px] sm:leading-9"
              dir="auto"
              data-testid="thread-title"
            >
              {title}
            </h1>
            {participants.length > 0 ? (
              <span className="max-lg:hidden">
                <AvatarGroup agents={participants.map(identity)} label={participantsLabel} />
              </span>
            ) : null}
            {thread.status === 'archived' ? <Chip tone="neutral">{t('tabArchived')}</Chip> : null}
            {thread.pinned ? <Chip tone="accent">{t('pinnedChip')}</Chip> : null}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRenaming(true)}>
            <Icon name="edit" size={16} />
            {t('rename')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-pressed={thread.pinned}
            data-testid="thread-pin"
            onClick={() => void togglePin()}
          >
            <Icon name="pin" size={16} />
            {thread.pinned ? t('unpin') : t('pin')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void patchThread({ status: thread.status === 'archived' ? 'active' : 'archived' })}
          >
            <Icon name="archive" size={16} />
            {thread.status === 'archived' ? t('unarchive') : t('archive')}
          </Button>
          <Button variant="danger" size="sm" onClick={() => void trash()}>
            <Icon name="trash" size={16} />
            {t('delete')}
          </Button>
        </div>
      </div>

      {olderCursor ? (
        <Button variant="ghost" size="sm" className="mt-4 self-center" onClick={() => void loadEarlier()}>
          {t('loadEarlier')}
        </Button>
      ) : null}

      <ol aria-label={t('messagesLabel')} className="mt-5 flex flex-col gap-5" data-testid="messages">
        {messages.map((m) => {
          const owner = m.authorType === 'owner';
          const failed = m.status === 'failed';
          const text = shownText(m);
          const fresh = !seenAtOpen.has(m.id);
          const agent = m.agent ? identity(m.agent) : null;
          return (
            <li
              key={m.id}
              className={`flex min-w-0 gap-2.5 ${owner ? 'justify-end' : 'items-start'} ${
                fresh ? 'animate-message-in' : ''
              }`}
              style={agent ? ({ '--agent-colour': agentColour(agent).cssVar } as CSSProperties) : undefined}
              data-testid={owner ? 'owner-message' : 'agent-message'}
              data-status={m.status}
              data-animated={fresh || undefined}
              aria-busy={m.status === 'streaming'}
            >
              {!owner ? (
                agent ? (
                  <AgentAvatar agent={agent} className="mt-6" />
                ) : (
                  <span className="size-8 shrink-0" />
                )
              ) : null}
              <div
                className={`flex min-w-0 flex-col ${owner ? 'max-w-[92%] items-end sm:max-w-[80%]' : 'max-w-full flex-1 sm:max-w-[85%]'}`}
              >
                <p
                  className={`mb-1 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-mute ${owner ? 'justify-end' : ''}`}
                  data-testid="message-label"
                >
                  <span className="font-semibold text-ink">{owner ? t('you') : (m.agent?.name ?? '')}</span>
                  {!owner && role(m.agent?.agentId) ? (
                    <span className="max-sm:sr-only">
                      {' · '}
                      {role(m.agent?.agentId)}
                    </span>
                  ) : null}
                  <span>
                    {' · '}
                    <bdi>{time(m.createdAt)}</bdi>
                  </span>
                  {m.mode === 'review' ? (
                    <span>
                      {' · '}
                      {t('modeReview')}
                    </span>
                  ) : null}
                  {m.mode === 'consolidated' ? (
                    <span>
                      {' · '}
                      {t('modeConsolidated')}
                    </span>
                  ) : null}
                  {m.round && m.round > 1 ? (
                    <span>
                      {' · '}
                      {t('round', { round: m.round })}
                    </span>
                  ) : null}
                </p>
                <div className={`min-w-0 ${bubbleClasses(owner)} ${owner ? '' : 'w-full'}`}>
                  {text ? <MessageText text={text} uiLanguage={locale} plain={owner} /> : null}
                  {m.status === 'streaming' ? (
                    <p className={text ? 'mt-1' : ''}>
                      <TypingDots label={t('writing')} />
                    </p>
                  ) : null}
                  {owner && m.skill?.name ? (
                    <p
                      className="mt-1.5 flex items-center gap-1 text-xs opacity-90"
                      data-testid="message-skill"
                    >
                      <Icon name="ai" size={14} />
                      <bdi>{t('skillUsed', { name: m.skill.name })}</bdi>
                    </p>
                  ) : null}
                  {owner && m.documentIds?.length ? (
                    <p
                      className="mt-1.5 inline-flex items-center gap-1 text-xs opacity-90"
                      data-testid="attached-count"
                    >
                      <Icon name="attach" size={14} />
                      {t('filesAttached', { count: m.documentIds.length })}
                    </p>
                  ) : null}
                  {owner && m.status === 'queued' ? (
                    <p className="mt-1 text-xs opacity-90">{t('queued')}</p>
                  ) : null}
                  {!owner && m.status === 'queued' ? (
                    <p className="mt-1 text-xs text-mute">{t('statusQueued')}</p>
                  ) : null}
                  {!owner && isFinal(m) ? <SourcesList citations={m.citations ?? []} /> : null}
                </div>
                {owner
                  ? null
                  : appCards.cards
                      .filter((c) => c.messageId === m.id)
                      .map((c) => <AppCard key={c.id} card={c} onChange={appCards.change} />)}
                {owner
                  ? null
                  : dayCards.cards
                      .filter((c) => c.messageId === m.id)
                      .map((c) => <DayCard key={c.id} card={c} onChange={dayCards.change} />)}
                {!owner && (m.status === 'incomplete' || m.status === 'stopped' || failed) ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className={chipClasses(failed ? 'err' : 'warn')} data-testid="message-status">
                      {m.status === 'incomplete'
                        ? t('statusIncomplete')
                        : m.status === 'stopped'
                          ? t('statusStopped')
                          : t('statusFailed')}
                    </span>
                    {m.systemCode && t.has(`system_${m.systemCode}`) ? (
                      <span role={failed ? 'alert' : undefined} className="text-ink">
                        {m.systemCode !== 'TOKEN_LIMIT_REACHED' && (failed || m.status === 'incomplete')
                          ? withReference(t(`system_${m.systemCode}`), errorReference(m.id), locale)
                          : t(`system_${m.systemCode}`)}
                      </span>
                    ) : null}
                    {m.status !== 'stopped' ? (
                      <Button variant="secondary" size="xs" onClick={() => void retry(m)}>
                        <Icon name="restore" size={14} />
                        {t('retry')}
                      </Button>
                    ) : null}
                    {isAdmin &&
                    (m.systemCode === 'AI_KEY_INVALID' ||
                      m.systemCode === 'AI_OUT_OF_CREDIT' ||
                      m.systemCode === 'AI_REQUEST_TOO_LARGE') ? (
                      <Link href={path('/settings/ai')} className={LINK}>
                        {t('aiSettingsLink')}
                      </Link>
                    ) : null}
                  </div>
                ) : null}
                {!owner && (m.status === 'complete' || m.status === 'incomplete') && m.content ? (
                  <RatingControls messageId={m.id} rating={m.rating ?? null} />
                ) : null}
                {!owner && (m.knowledgeQuestions?.length || m.moreKnowledgeQuestions) ? (
                  <KnowledgeQuestions
                    questions={m.knowledgeQuestions ?? []}
                    more={m.moreKnowledgeQuestions ?? 0}
                    onAnswered={refresh}
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {notices.length > 0 ? (
        <ul className="mt-4 space-y-2" data-testid="routing-notices" aria-live="polite">
          {notices.map((n, i) => {
            const target = n.suggestions?.[0];
            return (
              <li
                key={i}
                className="flex flex-wrap items-center gap-2 rounded-card border border-warn/30 bg-warn-bg px-4 py-3 text-sm text-warn"
              >
                <Icon name="alert" size={18} />
                {n.code === 'AGENT_DISABLED' ? (
                  <>
                    <span>{t('disabled', { mention: n.mention })}</span>
                    {target && isAdmin ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        className="ms-2"
                        onClick={() => void enable(target.agentId, target.name)}
                      >
                        {t('enableAgent', { name: target.name })}
                      </Button>
                    ) : null}
                  </>
                ) : n.code === 'AGENT_NOT_AVAILABLE' ? (
                  <span>{t('notAvailable', { mention: n.mention })}</span>
                ) : (
                  <span>
                    {t('notFound', { mention: n.mention })}
                    {n.suggestions?.length ? (
                      <>
                        {' '}
                        {t('didYouMean')}{' '}
                        {n.suggestions.map((x) => (
                          <bdi key={x.agentId} className="me-2 font-semibold">
                            {x.name}
                          </bdi>
                        ))}
                      </>
                    ) : null}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {message ? (
        <FormMessage kind={message.kind}>
          {message.text}{' '}
          {message.aiLink && isAdmin ? (
            <Link
              href={path(message.aiLink === 'aiGuideLink' ? '/settings/ai#guide' : '/settings/ai')}
              className="underline"
            >
              {t(message.aiLink)}
            </Link>
          ) : null}
        </FormMessage>
      ) : null}

      {active ? (
        <Button
          variant="danger"
          size="sm"
          className="mt-4 self-start"
          onClick={() => void stop()}
          data-testid="stop"
        >
          <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-err" />
          {Object.values(pending).some((p) => p.stop) ? t('stopping') : t('stop')}
        </Button>
      ) : null}

      <ChatComposer
        threadId={thread.id}
        agents={agents}
        skills={skills}
        busy={busy}
        sentCount={sentCount}
        uploadNotice={uploadNotice}
        cloud={cloud}
        initialText={initialText}
        onSend={(content, discuss, documentIds, skill) =>
          send({
            content,
            discuss,
            ...(documentIds.length ? { documentIds } : {}),
            ...(skill ? { skill: { agentId: skill.agentId, key: skill.key } } : {}),
          })
        }
      />

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? t('confirmTitle', { count: confirm.count }) : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {t('cancel')}
            </Button>
            <Button loading={busy} onClick={() => confirm && void send(confirm.draft)}>
              {t('confirmContinue')}
            </Button>
          </>
        }
      >
        {confirm ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {confirm.agents.map((a) => (
              <li key={a.agentId} className={`${chipClasses('neutral')} text-ink`}>
                <AgentAvatar agent={identity(a)} size="sm" />
                <bdi>{a.name}</bdi>
              </li>
            ))}
          </ul>
        ) : null}
      </Dialog>

      <Dialog
        open={picker !== null}
        onClose={() => setPicker(null)}
        title={t('pickerTitle')}
        description={t('pickerHint')}
      >
        {picker ? (
          <form
            {...nonCredentialFormProps}
            onSubmit={(e) => {
              e.preventDefault();
              if (picker.selected.length === 0) setPicker({ ...picker, error: true });
              else void send({ ...picker.draft, agentIds: picker.selected });
            }}
          >
            <fieldset className="-mx-1 max-h-72 space-y-1 overflow-auto px-1">
              <legend className="sr-only">{t('pickerTitle')}</legend>
              {agents
                .filter((a) => a.enabled)
                .map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-3 rounded-control px-2 py-2 text-sm hover:bg-surface-2"
                  >
                    <input
                      {...nonCredentialInputProps}
                      id={`pick-${a.id}`}
                      type="checkbox"
                      className={CHECK}
                      checked={picker.selected.includes(a.id)}
                      onChange={(e) =>
                        setPicker({
                          ...picker,
                          error: false,
                          selected: e.target.checked
                            ? [...picker.selected, a.id]
                            : picker.selected.filter((x) => x !== a.id),
                        })
                      }
                    />
                    <AgentAvatar
                      agent={{
                        id: a.id,
                        slug: a.slug,
                        colour: a.colour,
                        name: locale === 'ar' ? a.nameAr : a.nameEn,
                      }}
                      size="sm"
                    />
                    <span className="min-w-0">
                      <label htmlFor={`pick-${a.id}`} className="font-medium">
                        {locale === 'ar' ? a.nameAr : a.nameEn}
                      </label>
                      <span className="block text-xs text-mute">{locale === 'ar' ? a.roleAr : a.roleEn}</span>
                    </span>
                  </div>
                ))}
            </fieldset>
            {picker.error ? <FormMessage kind="error">{t('pickerNone')}</FormMessage> : null}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setPicker(null)}>
                {t('cancel')}
              </Button>
              <Button type="submit" loading={busy}>
                {t('pickerSend')}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
      {confirmElement}
    </section>
  );
}
