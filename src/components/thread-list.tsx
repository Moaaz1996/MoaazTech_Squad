'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';

import { api } from './api-client';
import type { PageView, ThreadView } from './chat-types';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

type Tab = 'active' | 'archived' | 'trashed';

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
export function ThreadList() {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('active');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [items, setItems] = useState<ThreadView[]>([]);
  const [trash, setTrash] = useState<TrashItemView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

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

  async function create() {
    const res = await api<ThreadView>(locale, '/threads', {
      method: 'POST',
      body: {},
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) router.push(`/chat/${res.data.id}`);
    else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function restore(id: string) {
    const res = await api<ThreadView>(locale, `/threads/${id}/restore`, { method: 'POST' });
    if (res.ok) {
      setMessage({ kind: 'success', text: t('restored') });
      void load(null);
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'active', label: t('tabActive') },
    { key: 'archived', label: t('tabArchived') },
    { key: 'trashed', label: t('tabTrash') },
  ];
  const empty = tab === 'trashed' ? trash.length === 0 : items.length === 0;

  return (
    <section aria-labelledby="chat-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="chat-title" className="text-2xl font-bold">
          {t('title')}
        </h1>
        <button
          type="button"
          onClick={() => void create()}
          className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600"
        >
          {t('newThread')}
        </button>
      </div>

      <form
        {...nonCredentialFormProps}
        role="search"
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setLoading(true);
          setSubmitted(query.trim());
        }}
      >
        <label htmlFor="thread-search" className="sr-only">
          {t('search')}
        </label>
        <input
          {...nonCredentialInputProps}
          id="thread-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search')}
          maxLength={200}
          dir="auto"
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2"
        />
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-surface px-4 py-2 hover:bg-slate-50"
        >
          {t('searchButton')}
        </button>
      </form>

      <div role="tablist" aria-label={t('tabsLabel')} className="mt-4 flex flex-wrap gap-2">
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
            className={
              tab === x.key
                ? 'rounded-full bg-brand-700 px-3 py-1 text-sm font-medium text-white'
                : 'rounded-full border border-slate-300 bg-surface px-3 py-1 text-sm hover:bg-slate-50'
            }
          >
            {x.label}
          </button>
        ))}
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div aria-busy={loading} aria-live="polite">
        {!loading && empty ? (
          <p className="mt-6 text-slate-700">{submitted ? t('noResults') : t('empty')}</p>
        ) : null}
        {tab === 'trashed' ? (
          <ul
            className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-surface"
            data-testid="trash-list"
          >
            {trash.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-medium" dir="auto">
                    {item.title || t('untitled')}
                  </p>
                  <p className="text-sm text-slate-600">
                    {t('purgeOn', { date: format.dateTime(new Date(item.purgeAt), { dateStyle: 'medium' }) })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void restore(item.id)}
                  className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50"
                >
                  {t('restore')}
                  <span className="sr-only"> {item.title}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ul
            className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-surface"
            data-testid="thread-list"
          >
            {items.map((thread) => (
              <li key={thread.id}>
                <Link href={`/chat/${thread.id}`} className="block p-4 hover:bg-slate-50">
                  <span className="block truncate font-medium" dir="auto">
                    {thread.title || t('untitled')}
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {thread.lastAddressees?.map((a) => a.name).join(locale === 'ar' ? '، ' : ', ')}
                    {thread.lastMessageAt ? (
                      <>
                        {thread.lastAddressees?.length ? ' · ' : ''}
                        {t('lastActivity', {
                          time: format.dateTime(new Date(thread.lastMessageAt), {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }),
                        })}
                      </>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {cursor ? (
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load(cursor);
          }}
          className="mt-4 rounded-md border border-slate-300 bg-surface px-4 py-2 text-sm hover:bg-slate-50"
        >
          {t('loadMore')}
        </button>
      ) : null}
    </section>
  );
}
