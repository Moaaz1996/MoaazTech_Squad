'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';
import { subscribeLive, type LiveStatus } from '@/lib/realtime-client';

import { api } from './api-client';
import { ChatComposer } from './chat-composer';
import {
  isFinal,
  type AgentRefView,
  type ChatAgent,
  type MessageView,
  type PageView,
  type RoutingNoticeView,
  type SendAccepted,
  type ThreadView,
} from './chat-types';
import { FormMessage } from './form-message';
import { KnowledgeQuestions, RatingControls, SourcesList } from './message-extras';
import { MessageText } from './message-text';
import type { UploadNoticeInfo } from './upload-notice';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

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
  uploadNotice,
}: {
  initialThread: ThreadView;
  initialMessages: PageView<MessageView>;
  agents: ChatAgent[];
  uploadNotice: UploadNoticeInfo | null;
}) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const [thread, setThread] = useState(initialThread);
  const [messages, setMessages] = useState<MessageView[]>(() => [...initialMessages.items].reverse());
  const [olderCursor, setOlderCursor] = useState(initialMessages.nextCursor);
  const [pending, setPending] = useState<Record<string, PendingTurn>>({});
  const [notices, setNotices] = useState<RoutingNoticeView[]>([]);
  const [message, setMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
    aiLink?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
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
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const pickerDialog = useRef<HTMLDialogElement>(null);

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

  useEffect(() => {
    if (confirm) confirmDialog.current?.showModal();
    else confirmDialog.current?.close();
  }, [confirm]);
  useEffect(() => {
    if (picker) pickerDialog.current?.showModal();
    else pickerDialog.current?.close();
  }, [picker]);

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
      aiLink: p.code === 'NO_AI_CONNECTION' || p.code === 'TRANSFER_NOTICE_REQUIRED',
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
      setMessage({ kind: 'success', text: t('enabledAgent', { name }) });
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function patchThread(body: Record<string, unknown>) {
    const res = await api<ThreadView>(locale, `/threads/${thread.id}`, { method: 'PATCH', body });
    if (res.ok) setThread(res.data);
    else setMessage({ kind: 'error', text: res.problem.title });
    return res.ok;
  }

  async function trash() {
    if (!window.confirm(t('deleteConfirm'))) return;
    const res = await api(locale, `/threads/${thread.id}`, { method: 'DELETE' });
    if (res.ok) router.push('/chat');
    else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function loadEarlier() {
    if (!olderCursor) return;
    const res = await api<PageView<MessageView>>(
      locale,
      `/threads/${thread.id}/messages?limit=${PAGE}&cursor=${olderCursor}`,
    );
    if (!res.ok) return;
    setMessages((prev) => [...[...res.data.items].reverse(), ...prev]);
    setOlderCursor(res.data.nextCursor);
  }

  const agentById = new Map(agents.map((a) => [a.id, a]));
  const role = (id: string | undefined) => {
    const a = id ? agentById.get(id) : undefined;
    return a ? (locale === 'ar' ? a.roleAr : a.roleEn) : '';
  };
  const time = (iso: string) => format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' });

  return (
    <section aria-labelledby="thread-title" className="flex flex-col">
      <Link href="/chat" className="text-sm text-brand-700 underline">
        {t('backToList')}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        {renaming ? (
          <form
            {...nonCredentialFormProps}
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(new FormData(e.currentTarget).get('title') ?? '').trim();
              if (title) void patchThread({ title }).then((ok) => ok && setRenaming(false));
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
              className="rounded-md border border-slate-300 px-3 py-1"
            />
            <button
              type="submit"
              className="rounded-md bg-brand-700 px-3 py-1 text-sm font-semibold text-white"
            >
              {t('save')}
            </button>
            <button type="button" onClick={() => setRenaming(false)} className="text-sm underline">
              {t('cancel')}
            </button>
          </form>
        ) : (
          <h1
            id="thread-title"
            className="min-w-0 break-words text-2xl font-bold"
            dir="auto"
            data-testid="thread-title"
          >
            {thread.title || t('untitled')}
          </h1>
        )}
        <div className="flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            onClick={() => setRenaming(true)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50"
          >
            {t('rename')}
          </button>
          <button
            type="button"
            onClick={() => void patchThread({ status: thread.status === 'archived' ? 'active' : 'archived' })}
            className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50"
          >
            {thread.status === 'archived' ? t('unarchive') : t('archive')}
          </button>
          <button
            type="button"
            onClick={() => void trash()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-red-800 hover:bg-red-50"
          >
            {t('delete')}
          </button>
        </div>
      </div>

      {olderCursor ? (
        <button
          type="button"
          onClick={() => void loadEarlier()}
          className="mt-4 self-center text-sm text-brand-700 underline"
        >
          {t('loadEarlier')}
        </button>
      ) : null}

      <ol aria-label={t('messagesLabel')} className="mt-4 flex flex-col gap-3" data-testid="messages">
        {messages.map((m) => {
          const owner = m.authorType === 'owner';
          const failed = m.status === 'failed';
          return (
            <li
              key={m.id}
              className={`max-w-full rounded-lg border p-3 sm:max-w-[85%] ${
                owner ? 'self-end border-brand-600/30 bg-blue-50' : 'self-start border-slate-200 bg-white'
              }`}
              data-testid={owner ? 'owner-message' : 'agent-message'}
              data-status={m.status}
              aria-busy={m.status === 'streaming'}
            >
              <p className="mb-1 text-xs text-slate-700" data-testid="message-label">
                <span className="font-semibold text-slate-900">
                  {owner ? t('you') : (m.agent?.name ?? '')}
                </span>
                {!owner && role(m.agent?.agentId) ? <span> · {role(m.agent?.agentId)}</span> : null}
                <span>
                  {' · '}
                  <bdi>{time(m.createdAt)}</bdi>
                </span>
                {m.mode === 'review' ? <span> · {t('modeReview')}</span> : null}
                {m.mode === 'consolidated' ? <span> · {t('modeConsolidated')}</span> : null}
                {m.round && m.round > 1 ? <span> · {t('round', { round: m.round })}</span> : null}
              </p>
              {shownText(m) ? <MessageText text={shownText(m)} uiLanguage={locale} /> : null}
              {owner && m.documentIds?.length ? (
                <p className="mt-1 text-xs text-slate-700" data-testid="attached-count">
                  {t('filesAttached', { count: m.documentIds.length })}
                </p>
              ) : null}
              {!owner && isFinal(m) ? <SourcesList citations={m.citations ?? []} /> : null}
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
              {m.status === 'streaming' ? (
                <p className="mt-1 text-xs italic text-slate-600">{t('writing')}</p>
              ) : null}
              {owner && m.status === 'queued' ? (
                <p className="mt-1 text-xs text-slate-700">{t('queued')}</p>
              ) : null}
              {!owner && m.status === 'queued' ? (
                <p className="mt-1 text-xs text-slate-700">{t('statusQueued')}</p>
              ) : null}
              {!owner && (m.status === 'incomplete' || m.status === 'stopped' || failed) ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${failed ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900'}`}
                    data-testid="message-status"
                  >
                    {m.status === 'incomplete'
                      ? t('statusIncomplete')
                      : m.status === 'stopped'
                        ? t('statusStopped')
                        : t('statusFailed')}
                  </span>
                  {m.systemCode && t.has(`system_${m.systemCode}`) ? (
                    <span role={failed ? 'alert' : undefined} className="text-slate-800">
                      {t(`system_${m.systemCode}`)}
                    </span>
                  ) : null}
                  {m.status !== 'stopped' ? (
                    <button
                      type="button"
                      onClick={() => void retry(m)}
                      className="rounded-md border border-slate-300 px-2 py-0.5 hover:bg-slate-50"
                    >
                      {t('retry')}
                    </button>
                  ) : null}
                  {m.systemCode === 'AI_KEY_INVALID' ||
                  m.systemCode === 'AI_OUT_OF_CREDIT' ||
                  m.systemCode === 'AI_REQUEST_TOO_LARGE' ? (
                    <Link href="/settings/ai" className="text-brand-700 underline">
                      {t('aiSettingsLink')}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {notices.length > 0 ? (
        <ul className="mt-3 space-y-2" data-testid="routing-notices" aria-live="polite">
          {notices.map((n, i) => {
            const target = n.suggestions?.[0];
            return (
              <li key={i} className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
                {n.code === 'AGENT_DISABLED' ? (
                  <>
                    {t('disabled', { mention: n.mention })}{' '}
                    {target ? (
                      <button
                        type="button"
                        onClick={() => void enable(target.agentId, target.name)}
                        className="ms-2 rounded-md border border-amber-400 bg-white px-2 py-0.5 hover:bg-amber-100"
                      >
                        {t('enableAgent', { name: target.name })}
                      </button>
                    ) : null}
                  </>
                ) : (
                  <>
                    {t('notFound', { mention: n.mention })}
                    {n.suggestions?.length ? (
                      <>
                        {' '}
                        {t('didYouMean')}{' '}
                        {n.suggestions.map((s) => (
                          <bdi key={s.agentId} className="me-2 font-semibold">
                            {s.name}
                          </bdi>
                        ))}
                      </>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {message ? (
        <FormMessage kind={message.kind}>
          {message.text}{' '}
          {message.aiLink ? (
            <Link href="/settings/ai" className="underline">
              {t('aiSettingsLink')}
            </Link>
          ) : null}
        </FormMessage>
      ) : null}

      {active ? (
        <button
          type="button"
          onClick={() => void stop()}
          className="mt-3 self-start rounded-md border border-red-300 bg-white px-4 py-2 font-semibold text-red-800 hover:bg-red-50"
          data-testid="stop"
        >
          {Object.values(pending).some((p) => p.stop) ? t('stopping') : t('stop')}
        </button>
      ) : null}

      <ChatComposer
        threadId={thread.id}
        agents={agents}
        busy={busy}
        uploadNotice={uploadNotice}
        onSend={(content, discuss, documentIds) =>
          send({ content, discuss, ...(documentIds.length ? { documentIds } : {}) })
        }
      />

      <dialog
        ref={confirmDialog}
        aria-labelledby="confirm-title"
        onCancel={() => setConfirm(null)}
        className="max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
      >
        {confirm ? (
          <div className="p-5">
            <h2 id="confirm-title" className="text-lg font-semibold">
              {t('confirmTitle', { count: confirm.count })}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              {confirm.agents.map((a) => (
                <li key={a.agentId} className="rounded bg-slate-100 px-2 py-0.5">
                  {a.name}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="rounded-md border border-slate-300 px-4 py-2"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send(confirm.draft)}
                className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
              >
                {t('confirmContinue')}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>

      <dialog
        ref={pickerDialog}
        aria-labelledby="picker-title"
        onCancel={() => setPicker(null)}
        className="max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
      >
        {picker ? (
          <form
            {...nonCredentialFormProps}
            className="p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (picker.selected.length === 0) setPicker({ ...picker, error: true });
              else void send({ ...picker.draft, agentIds: picker.selected });
            }}
          >
            <h2 id="picker-title" className="text-lg font-semibold">
              {t('pickerTitle')}
            </h2>
            <p className="mt-1 text-sm text-slate-700">{t('pickerHint')}</p>
            <fieldset className="mt-3 max-h-72 space-y-2 overflow-auto">
              <legend className="sr-only">{t('pickerTitle')}</legend>
              {agents
                .filter((a) => a.enabled)
                .map((a) => (
                  <div key={a.id} className="flex items-start gap-2 text-sm">
                    <input
                      {...nonCredentialInputProps}
                      id={`pick-${a.id}`}
                      type="checkbox"
                      className="mt-1"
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
                    <span>
                      <label htmlFor={`pick-${a.id}`} className="font-medium">
                        {locale === 'ar' ? a.nameAr : a.nameEn}
                      </label>
                      <span className="block text-xs text-slate-600">
                        {locale === 'ar' ? a.roleAr : a.roleEn}
                      </span>
                    </span>
                  </div>
                ))}
            </fieldset>
            {picker.error ? <FormMessage kind="error">{t('pickerNone')}</FormMessage> : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPicker(null)}
                className="rounded-md border border-slate-300 px-4 py-2"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
              >
                {t('pickerSend')}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </section>
  );
}
