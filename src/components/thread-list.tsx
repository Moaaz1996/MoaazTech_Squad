'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';

import { api } from './api-client';
import type { PageView, ThreadView } from './chat-types';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { AvatarGroup } from './ui/agent-avatar';
import { Button } from './ui/button';
import { PageHeader } from './ui/card';
import { EmptyState } from './ui/empty-state';
import { INPUT } from './ui/field';
import { Icon } from './ui/icons';
import { SkeletonList } from './ui/skeleton';
import { TabTrack, tabItemClasses } from './ui/tabs';
import { useToast } from './ui/toast';
import { useTrashChange } from './trash-events';
import { useAppPath } from './use-app-path';

type Tab = 'active' | 'archived' | 'trashed';

/** RULE-080 (CR-012): at most 10 pinned conversations. */
const MAX_PINS = 10;

interface TrashItemView {
  type: string;
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

/** One page of conversations or of the Trash. */
async function fetchPage(
  locale: Locale,
  tab: Tab,
  q: string,
  more: string | null,
): Promise<{ threads: ThreadView[]; trash: TrashItemView[]; cursor: string | null; error?: string }> {
  if (tab === 'trashed') {
    const res = await api<PageView<TrashItemView>>(locale, `/trash${more ? `?cursor=${more}` : ''}`);
    return res.ok
      ? {
          threads: [],
          // KB items and documents have their own Trash on their pages (API-106 lists every type).
          trash: res.data.items.filter((item) => item.type === 'thread'),
          cursor: res.data.nextCursor,
        }
      : { threads: [], trash: [], cursor: null, error: res.problem.title };
  }
  const params = new URLSearchParams({ status: tab });
  if (q) params.set('q', q);
  if (more) params.set('cursor', more);
  const res = await api<PageView<ThreadView>>(locale, `/threads?${params.toString()}`);
  return res.ok
    ? { threads: res.data.items, trash: [], cursor: res.data.nextCursor }
    : { threads: [], trash: [], cursor: null, error: res.problem.title };
}

/** US-011 / US-012: conversations, search by content, archived, Trash with restore (API-034, 035, 039, 106). */
/** What the list needs to colour an agent's avatar: the built-in slug and the owner's choice (CR-012). */
export type AgentColourMap = Record<string, { slug: string | null; colour: string | null }>;

export function ThreadList({ agentColours = {} }: { agentColours?: AgentColourMap }) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const path = useAppPath();
  const [tab, setTab] = useState<Tab>('active');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [items, setItems] = useState<ThreadView[]>([]);
  const [trash, setTrash] = useState<TrashItemView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const toast = useToast();

  const load = useCallback(
    (more: string | null) =>
      fetchPage(locale, tab, submitted, more).then((page) => {
        if (page.error) setMessage({ kind: 'error', text: page.error });
        else if (tab === 'trashed') setTrash((prev) => (more ? [...prev, ...page.trash] : page.trash));
        else setItems((prev) => (more ? [...prev, ...page.threads] : page.threads));
        setCursor(page.cursor);
        setLoading(false);
      }),
    [locale, submitted, tab],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  // CR-012: Undo of a Move to Trash made on the conversation's page brings it back here.
  useTrashChange(useCallback(() => void load(null), [load]));

  async function togglePin(thread: ThreadView) {
    // CR-012 (RULE-080, EC-084): at most 10 pins; the limit message stays next to the list.
    const pin = !thread.pinned;
    const res = await api<ThreadView>(locale, `/threads/${thread.id}`, {
      method: 'PATCH',
      body: { pinned: pin },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage(null);
    toast(pin ? t('pinnedToast') : t('unpinnedToast'));
    await load(null);
  }

  async function create() {
    const res = await api<ThreadView>(locale, '/threads', {
      method: 'POST',
      body: {},
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) router.push(path(`/chat/${res.data.id}`));
    else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function restore(id: string) {
    const res = await api<ThreadView>(locale, `/threads/${id}/restore`, { method: 'POST' });
    if (res.ok) {
      toast(t('restored'));
      void load(null);
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'active', label: t('tabActive') },
    { key: 'archived', label: t('tabArchived') },
    { key: 'trashed', label: t('tabTrash') },
  ];
  const empty = tab === 'trashed' ? trash.length === 0 : items.length === 0;

  const tabIndex = tabs.findIndex((x) => x.key === tab);
  // CR-012 (RULE-080, D-9): without a search the pinned conversations come first in their own section (API-034
  // lists them first); search results keep their order and show a pin mark.
  const pinnedThreads = submitted ? [] : items.filter((x) => x.pinned);
  const otherThreads = submitted ? items : items.filter((x) => !x.pinned);

  const row = (thread: ThreadView) => {
    const agents = thread.lastAddressees ?? [];
    const name = thread.title || t('untitled');
    return (
      <li key={thread.id} className="flex items-center" data-pinned={thread.pinned || undefined}>
        <Link
          href={path(`/chat/${thread.id}`)}
          className="group flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2"
        >
          {agents.length > 0 ? (
            <AvatarGroup
              agents={agents.map((a) => ({
                id: a.agentId,
                slug: agentColours[a.agentId]?.slug ?? null,
                colour: agentColours[a.agentId]?.colour ?? null,
                name: a.name,
              }))}
              label={t('participants', {
                names: agents.map((a) => a.name).join(locale === 'ar' ? '، ' : ', '),
              })}
              size="md"
              max={3}
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-ink"
            >
              <Icon name="chat" size={18} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              {thread.pinned && submitted ? (
                <span className="shrink-0 text-accent" data-testid="pin-mark">
                  <Icon name="pin" size={14} aria-hidden="true" />
                  <span className="sr-only">{t('pinnedChip')}</span>
                </span>
              ) : null}
              <span className="truncate" dir="auto">
                {name}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-sm text-mute">
              {agents.map((a) => a.name).join(locale === 'ar' ? '، ' : ', ')}
              {thread.lastMessageAt ? (
                <>
                  {agents.length ? ' · ' : ''}
                  {t('lastActivity', {
                    time: format.dateTime(new Date(thread.lastMessageAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  })}
                </>
              ) : null}
            </span>
          </span>
          <Icon
            name="chevron"
            size={16}
            className="text-mute transition-transform duration-200 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
          />
        </Link>
        <button
          type="button"
          aria-pressed={thread.pinned}
          aria-label={thread.pinned ? t('unpinItem', { title: name }) : t('pinItem', { title: name })}
          title={thread.pinned ? t('unpin') : t('pin')}
          data-testid="pin-toggle"
          onClick={() => void togglePin(thread)}
          className={`me-2 grid size-10 shrink-0 place-items-center rounded-control transition-colors hover:bg-surface-2 ${
            thread.pinned ? 'text-accent' : 'text-mute'
          }`}
        >
          <Icon name="pin" size={18} />
        </button>
      </li>
    );
  };
  const listCard =
    'mt-4 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card';

  return (
    <section aria-labelledby="chat-title">
      <PageHeader
        id="chat-title"
        title={t('title')}
        subtitle={t('subtitle')}
        action={
          <Button onClick={() => void create()}>
            <Icon name="plus" size={18} />
            {t('newThread')}
          </Button>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <TabTrack count={tabs.length} index={tabIndex} label={t('tabsLabel')} role="tablist">
          {tabs.map((x) => (
            <button
              key={x.key}
              type="button"
              role="tab"
              aria-selected={tab === x.key}
              onClick={() => {
                setLoading(true);
                setTab(x.key);
              }}
              className={tabItemClasses(tab === x.key)}
            >
              {x.label}
            </button>
          ))}
        </TabTrack>
        <form
          {...nonCredentialFormProps}
          role="search"
          className="flex min-w-0 gap-2 md:w-80"
          onSubmit={(e) => {
            e.preventDefault();
            setLoading(true);
            setSubmitted(query.trim());
          }}
        >
          <label htmlFor="thread-search" className="sr-only">
            {t('search')}
          </label>
          <span className="relative min-w-0 flex-1">
            <Icon
              name="search"
              size={18}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-mute"
            />
            <input
              {...nonCredentialInputProps}
              id="thread-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('search')}
              maxLength={200}
              dir="auto"
              className={`${INPUT} ps-10`}
            />
          </span>
          <Button type="submit" variant="secondary">
            {t('searchButton')}
          </Button>
        </form>
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div aria-busy={loading} aria-live="polite" className="mt-4">
        {loading && empty ? <SkeletonList rows={4} /> : null}
        {!loading && empty ? (
          <EmptyState
            icon={tab === 'trashed' ? 'trash' : submitted ? 'search' : 'chat'}
            action={
              tab === 'active' && !submitted ? (
                <Button variant="secondary" size="sm" onClick={() => void create()}>
                  <Icon name="plus" size={16} />
                  {t('newThread')}
                </Button>
              ) : undefined
            }
          >
            {submitted ? t('noResults') : t('empty')}
          </EmptyState>
        ) : null}
        {tab === 'trashed' ? (
          <ul className={`${listCard} empty:hidden`} data-testid="trash-list">
            {trash.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-mute"
                  >
                    <Icon name="chat" size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium" dir="auto">
                      {item.title || t('untitled')}
                    </p>
                    <p className="text-sm text-mute">
                      {t('purgeOn', {
                        date: format.dateTime(new Date(item.purgeAt), { dateStyle: 'medium' }),
                      })}
                    </p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void restore(item.id)}>
                  <Icon name="restore" size={16} />
                  {t('restore')}
                  <span className="sr-only"> {item.title}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {pinnedThreads.length > 0 ? (
              <section aria-labelledby="pinned-title" className="mt-4" data-testid="pinned-section">
                <h2 id="pinned-title" className="flex items-center gap-2 text-base font-semibold">
                  <Icon name="pin" size={16} className="text-accent" />
                  {t('pinnedTitle', { count: pinnedThreads.length, max: MAX_PINS })}
                </h2>
                <p className="mt-1 text-sm text-mute">{t('pinnedHint', { max: MAX_PINS })}</p>
                <ul className={listCard} data-testid="pinned-list">
                  {pinnedThreads.map(row)}
                </ul>
              </section>
            ) : null}
            {pinnedThreads.length > 0 && otherThreads.length > 0 ? (
              <h2 className="mt-6 text-base font-semibold">{t('otherTitle')}</h2>
            ) : null}
            <ul className={`${listCard} empty:hidden`} data-testid="thread-list">
              {otherThreads.map(row)}
            </ul>
          </>
        )}
      </div>
      {cursor ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          onClick={() => {
            setLoading(true);
            void load(cursor);
          }}
        >
          {t('loadMore')}
        </Button>
      ) : null}
    </section>
  );
}
