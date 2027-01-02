'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';
import { pageOf } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';

import { AgentLabels, type AgentColourMap } from './agent-labels';
import { api } from './api-client';
import type { PageView, ThreadView } from './chat-types';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { AvatarGroup } from './ui/agent-avatar';
import { Button } from './ui/button';
import { PageHeader } from './ui/card';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { INPUT } from './ui/field';
import { Icon } from './ui/icons';
import { Pagination, type PagingView } from './ui/pagination';
import { RowActions } from './ui/row-actions';
import { SkeletonList } from './ui/skeleton';
import { TabTrack, tabItemClasses } from './ui/tabs';
import { useToast, useUndo } from './ui/toast';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';
import { deleteFromTrash, readTrash } from './trash-delete';
import { announceTrashChange, useTrashChange } from './trash-events';
import { useAppPath } from './use-app-path';

const TABS = ['active', 'archived', 'trashed'] as const;
type Tab = (typeof TABS)[number];

/** RULE-080 (CR-012): at most 10 pinned conversations. */
const MAX_PINS = 10;

interface TrashItemView {
  type: string;
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

interface Loaded {
  threads: ThreadView[];
  trash: TrashItemView[];
  paging: PagingView | null;
  error?: string;
}

/** One numbered page of conversations, or of the conversations in the Trash (RULE-186, RULE-188). */
async function fetchPage(locale: Locale, tab: Tab, q: string, page: number, rows: Rows): Promise<Loaded> {
  const params = new URLSearchParams({ page: String(page), limit: String(rows) });
  if (tab === 'trashed') {
    params.set('type', 'thread');
    const res = await api<PageView<TrashItemView> & { paging: PagingView }>(
      locale,
      `/trash?${params.toString()}`,
    );
    return res.ok
      ? { threads: [], trash: res.data.items, paging: res.data.paging }
      : { threads: [], trash: [], paging: null, error: res.problem.title };
  }
  params.set('status', tab);
  if (q) params.set('q', q);
  const res = await api<PageView<ThreadView> & { paging: PagingView }>(
    locale,
    `/threads?${params.toString()}`,
  );
  return res.ok
    ? { threads: res.data.items, trash: [], paging: res.data.paging }
    : { threads: [], trash: [], paging: null, error: res.problem.title };
}

/**
 * US-011, US-012, US-182: conversations, search by content, Archived and Trash (API-034, 035, 037..039, 106, 274, 276). CR-042:
 * every card has its actions (RULE-186) and the labels of its agents (RULE-187); numbered pages, with tab, search and page in the
 * address (RULE-188).
 */
export function ThreadList({
  agentColours = {},
  rows: initialRows,
}: {
  agentColours?: AgentColourMap;
  rows: Rows;
}) {
  const t = useTranslations('chat');
  const tu = useTranslations('ui');
  const tt = useTranslations('trash');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const path = useAppPath();
  const [address, go] = useAddress();
  const tab = TABS.find((x) => x === address.get('tab')) ?? 'active';
  const submitted = tab === 'trashed' ? '' : (address.get('q') ?? '').slice(0, 200);
  const page = pageOf(address.get('page'));
  const [rows, setRows] = useRows('conversations', initialRows);
  const [query, setQuery] = useState(submitted);
  const [items, setItems] = useState<ThreadView[]>([]);
  const [trash, setTrash] = useState<TrashItemView[]>([]);
  const [paging, setPaging] = useState<PagingView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [confirm, confirmElement] = useConfirm();
  const toast = useToast();
  const undo = useUndo();
  const newest = useRef(0);

  const load = useCallback(() => {
    const mine = ++newest.current;
    return fetchPage(locale, tab, submitted, page, rows).then((next) => {
      if (mine !== newest.current) return; // another tab, search or page was chosen meanwhile
      if (next.error) setMessage({ kind: 'error', text: next.error });
      setItems(next.threads);
      setTrash(next.trash);
      setPaging(next.paging);
      setLoading(false);
      // EC-377: the address names the page that is shown.
      if (next.paging && next.paging.page !== page)
        go({ page: next.paging.page > 1 ? String(next.paging.page) : null });
    });
  }, [go, locale, page, rows, submitted, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  // CR-012: Undo of a Move to Trash, also one made on the conversation's page, brings it back here.
  useTrashChange(useCallback(() => void load(), [load]));

  function open(changes: Record<string, string | null>) {
    setLoading(true);
    setMessage(null);
    go({ page: null, ...changes });
  }

  /** EC-375: what was changed in another window is said, and the list shows how it is now. */
  async function failed(problem: { title: string; code?: string }) {
    setMessage({ kind: 'error', text: problem.code === 'NOT_FOUND' ? t('changedElsewhere') : problem.title });
    await load();
  }

  const patch = (id: string, body: { pinned?: boolean; status?: 'active' | 'archived' }) =>
    api<ThreadView>(locale, `/threads/${id}`, { method: 'PATCH', body });

  async function togglePin(thread: ThreadView) {
    // CR-012 (RULE-080, EC-084): at most 10 pins; the limit message stays next to the list.
    const pin = !thread.pinned;
    const res = await patch(thread.id, { pinned: pin });
    if (!res.ok) return failed(res.problem);
    setMessage(null);
    toast(pin ? t('pinnedToast') : t('unpinnedToast'));
    await load();
  }

  async function move(thread: ThreadView, status: 'active' | 'archived') {
    const res = await patch(thread.id, { status });
    if (!res.ok) return failed(res.problem);
    setMessage(null);
    undo({
      text: status === 'archived' ? t('archivedToast') : t('activeToast'),
      focusId: 'chat-title',
      onUndo: async () => {
        const back = await patch(thread.id, { status: status === 'archived' ? 'active' : 'archived' });
        if (!back.ok) toast(back.problem.title, 'error');
        announceTrashChange();
      },
    });
    await load();
  }

  async function moveToTrash(thread: ThreadView) {
    const res = await api(locale, `/threads/${thread.id}`, { method: 'DELETE' });
    if (!res.ok) return failed(res.problem);
    setMessage(null);
    undo({
      text: tu('movedToTrash'),
      focusId: 'chat-title',
      onUndo: async () => {
        const back = await api(locale, `/threads/${thread.id}/restore`, { method: 'POST' });
        if (back.ok) toast(t('restored'));
        else toast(back.problem.title, 'error');
        announceTrashChange();
      },
    });
    await load();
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
    if (!res.ok) return failed(res.problem);
    setMessage(null);
    toast(t('restored'));
    await load();
  }

  /** RULE-181, RULE-183: after a question; what could not be deleted stays and is named (EC-371). */
  async function deleteForGood(chosen: TrashItemView[]) {
    setBusy(true);
    setMessage(null);
    const res = await deleteFromTrash(locale, chosen);
    await load();
    setBusy(false);
    const names = res.failed.map((x) => x.title || t('untitled')).join(locale === 'ar' ? '، ' : ', ');
    const problem = res.error ?? (names ? `${tt('notDeletedTitle')} ${names}` : null);
    if (problem) setMessage({ kind: 'error', text: problem });
    if (res.deleted > 0 || !problem) toast(tt('deletedMany', { count: res.deleted }));
  }

  async function deleteOne(item: TrashItemView) {
    const title = item.title || t('untitled');
    const sure = await confirm({
      title: t('deleteTitle'),
      description: t.rich('deleteQuestion', { item: () => <bdi className="font-medium">{title}</bdi> }),
      confirmLabel: tt('delete'),
    });
    if (sure) await deleteForGood([item]);
  }

  async function emptyTrash() {
    setBusy(true);
    const all = await readTrash<TrashItemView>(locale, 'thread');
    setBusy(false);
    if (all.error) return setMessage({ kind: 'error', text: all.error });
    if (all.items.length === 0) return load();
    const sure = await confirm({
      title: t('emptyTitle'),
      description: t('emptyQuestion', { count: all.items.length }),
      confirmLabel: tt('emptyTrash'),
    });
    if (sure) await deleteForGood(all.items);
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
    const agents = thread.agents ?? [];
    const name = thread.title || t('untitled');
    const archived = thread.status === 'archived';
    return (
      <li key={thread.id} className="flex items-center" data-pinned={thread.pinned || undefined}>
        <Link
          href={path(`/chat/${thread.id}`)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-card px-4 py-3.5 transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2"
        >
          {agents.length > 0 ? (
            <AvatarGroup
              agents={agents.map((a) => ({
                id: a.agentId,
                slug: a.agentId ? (agentColours[a.agentId]?.slug ?? null) : null,
                colour: a.agentId ? (agentColours[a.agentId]?.colour ?? null) : null,
                name: a.name || '?',
              }))}
              label={t('participants', {
                names: agents.map((a) => a.name || t('formerAgent')).join(locale === 'ar' ? '، ' : ', '),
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
            <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-mute">
              <AgentLabels agents={agents} colours={agentColours} />
              {thread.lastMessageAt ? (
                <span>
                  {t('lastActivity', {
                    time: format.dateTime(new Date(thread.lastMessageAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  })}
                </span>
              ) : null}
            </span>
          </span>
        </Link>
        <RowActions
          label={t('actionsItem', { title: name })}
          actions={[
            {
              icon: 'pin',
              label: thread.pinned ? t('unpin') : t('pin'),
              name: thread.pinned ? t('unpinItem', { title: name }) : t('pinItem', { title: name }),
              pressed: thread.pinned,
              testId: 'pin-toggle',
              onSelect: () => void togglePin(thread),
            },
            {
              icon: archived ? 'inbox' : 'archive',
              label: archived ? t('unarchive') : t('archive'),
              name: archived ? t('unarchiveItem', { title: name }) : t('archiveItem', { title: name }),
              onSelect: () => void move(thread, archived ? 'active' : 'archived'),
            },
            {
              icon: 'trash',
              label: t('toTrash'),
              name: t('toTrashItem', { title: name }),
              onSelect: () => void moveToTrash(thread),
            },
          ]}
        />
      </li>
    );
  };
  const listCard = 'mt-4 divide-y divide-line rounded-card border border-line bg-surface shadow-card';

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
                if (tab !== x.key) open({ tab: x.key === 'active' ? null : x.key });
              }}
              className={tabItemClasses(tab === x.key)}
            >
              {x.label}
            </button>
          ))}
        </TabTrack>
        {tab === 'trashed' ? (
          trash.length > 0 ? (
            <Button variant="danger" size="sm" disabled={busy} onClick={() => void emptyTrash()}>
              <Icon name="trash" size={16} />
              {tt('emptyTrash')}
            </Button>
          ) : null
        ) : (
          <form
            {...nonCredentialFormProps}
            role="search"
            className="flex min-w-0 gap-2 md:w-80"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim() !== submitted) open({ q: query.trim() });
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
        )}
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
                <span className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => void restore(item.id)}>
                    <Icon name="restore" size={16} />
                    {t('restore')}
                    <span className="sr-only"> {item.title || t('untitled')}</span>
                  </Button>
                  <Button variant="danger" size="sm" disabled={busy} onClick={() => void deleteOne(item)}>
                    <Icon name="trash" size={16} />
                    {tt('delete')}
                    <span className="sr-only"> {item.title || t('untitled')}</span>
                  </Button>
                </span>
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
      {paging && paging.total > 0 ? (
        <p className="mt-4 text-center text-sm text-mute" data-testid="list-total">
          {t('total', { count: paging.total })}
        </p>
      ) : null}
      <Pagination
        paging={paging}
        label={t('pagesLabel')}
        busy={loading}
        onPage={(to) => {
          open({ page: to > 1 ? String(to) : null });
          document.getElementById('chat-title')?.scrollIntoView({ block: 'nearest' });
        }}
        rows={rows}
        onRows={(next, to) => {
          setRows(next);
          open({ page: to > 1 ? String(to) : null, rows: null });
        }}
      />
      {confirmElement}
    </section>
  );
}
