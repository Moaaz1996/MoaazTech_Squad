'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { Rows } from '@/lib/rows';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { PageHeader } from './ui/card';
import { chipClasses } from './ui/chip';
import { useNotificationState } from './notification-state';
import { EmptyState } from './ui/empty-state';
import { CHECK, LINK } from './ui/field';
import { Icon } from './ui/icons';
import { Pagination, type PagingView } from './ui/pagination';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';
import { useAppPath } from './use-app-path';

export interface NotificationView {
  id: string;
  type: 'reminder' | 'daily_report' | 'scheduled_report' | 'system_alert';
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  deliveries: { channel: string; status: string; attempts: number; lastErrorCode: string | null }[];
}

interface PageView {
  items: NotificationView[];
  paging?: PagingView;
}

const FAILED = new Set(['failed', 'fallback_used']);

/**
 * US-039 notification centre (API-094..096, FR-041): newest first, unread marked, delivery failures shown per
 * channel (RULE-044, RULE-046), mark one or all read, unread filter, older pages. History is kept 90 days.
 */
export function NotificationCentre({
  initial,
  rows: initialRows,
  timeZone,
}: {
  initial: PageView;
  rows: Rows;
  timeZone: string;
}) {
  const path = useAppPath();
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const [items, setItems] = useState(initial.items);
  const [paging, setPaging] = useState(initial.paging ?? null);
  const [, go] = useAddress();
  const [rows, setRows] = useRows('notifications', initialRows);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { revision, setUnread, refresh } = useNotificationState();
  const seenRevision = useRef(revision);
  // RULE-057 / US-052: Gregorian calendar, Western digits, the owner's time zone.
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
  const [error, setError] = useState<string | null>(null);

  /** RULE-188: one numbered page; `quiet`: a refresh in the background shows no error. */
  const show = useCallback(
    async (unread: boolean, page: number, limit: Rows, quiet = false) => {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (unread) query.set('unread', 'true');
      const res = await api<PageView>(locale, `/notifications?${query.toString()}`);
      if (!res.ok) return quiet ? undefined : setError(res.problem.title);
      setItems(res.data.items);
      setPaging(res.data.paging ?? null);
      const shown = res.data.paging?.page ?? 1;
      go({ page: shown > 1 ? String(shown) : null, rows: null });
    },
    [go, locale],
  );
  const page = paging?.page ?? 1;
  const view = useRef({ unreadOnly, page, rows });
  useEffect(() => {
    view.current = { unreadOnly, page, rows };
  }, [unreadOnly, page, rows]);

  // FR-113, NFR-023: after a new notification (live event or refresh) the open page shows how the list is now.
  useEffect(() => {
    if (revision === seenRevision.current) return;
    seenRevision.current = revision;
    void show(view.current.unreadOnly, view.current.page, view.current.rows, true);
  }, [revision, show]);

  async function toggleUnread(next: boolean) {
    setUnreadOnly(next);
    await show(next, 1, rows);
  }

  async function read(id: string) {
    const res = await api(locale, `/notifications/${id}/read`, { method: 'POST' });
    if (!res.ok) return setError(res.problem.title);
    const now = new Date().toISOString();
    if (items.find((n) => n.id === id)?.readAt === null) setUnread((count) => count - 1); // at once (DEF-038)
    void refresh(); // then what the server says
    setItems((prev) =>
      unreadOnly
        ? prev.filter((n) => n.id !== id)
        : prev.map((n) => (n.id === id ? { ...n, readAt: now } : n)),
    );
  }

  async function readAll() {
    const res = await api(locale, '/notifications/read-all', { method: 'POST' });
    if (!res.ok) return setError(res.problem.title);
    const now = new Date().toISOString();
    // EC-107: the server marks what existed when the request arrived; a notification created since stays unread, so
    // the number is set to 0 at once and then read back from the server (it shows 1 if one arrived meanwhile).
    setUnread(0);
    void refresh();
    setItems((prev) => (unreadOnly ? [] : prev.map((n) => ({ ...n, readAt: n.readAt ?? now }))));
  }

  return (
    <section aria-labelledby="centre-title">
      <PageHeader
        id="centre-title"
        title={t('title')}
        subtitle={t('historyNote')}
        action={
          <>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => void toggleUnread(e.target.checked)}
                className={CHECK}
              />
              {t('unreadOnly')}
            </label>
            <button type="button" onClick={() => void readAll()} className={buttonClasses('secondary', 'sm')}>
              <Icon name="check" size={16} />
              {t('markAllRead')}
            </button>
          </>
        }
      />
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {items.length === 0 ? (
        <EmptyState icon="inbox">{t('empty')}</EmptyState>
      ) : (
        <ul className="mt-6 space-y-3" aria-label={t('listLabel')}>
          {items.map((n) => {
            const failures = n.deliveries.filter((d) => FAILED.has(d.status));
            const unread = n.readAt === null;
            return (
              <li
                key={n.id}
                data-testid="notification"
                className={`relative overflow-hidden rounded-card border p-4 shadow-card ${unread ? 'border-accent/60 bg-surface ps-5 before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-brand-gradient before:content-[""]' : 'border-line bg-surface'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-mute">
                      {unread ? <span className={`me-2 ${chipClasses('accent')}`}>{t('unread')}</span> : null}
                      {t(`type_${n.type}`)} · <bdi>{format.format(new Date(n.createdAt))}</bdi>
                    </p>
                    <p className="mt-1 font-semibold break-words">{n.title}</p>
                    {n.body ? <p className="mt-1 text-sm break-words text-ink">{n.body}</p> : null}
                    {n.link ? (
                      <Link href={path(n.link)} className={`mt-1 inline-block text-sm ${LINK}`}>
                        {t('open')}
                      </Link>
                    ) : null}
                  </div>
                  {unread ? (
                    <button
                      type="button"
                      onClick={() => void read(n.id)}
                      className={`shrink-0 ${buttonClasses('secondary', 'xs')}`}
                      aria-label={`${t('markRead')}: ${n.title}`}
                    >
                      {t('markRead')}
                    </button>
                  ) : null}
                </div>
                {failures.length > 0 ? (
                  <ul
                    className="mt-3 space-y-1 rounded-control bg-err-bg px-3 py-2 text-sm text-err"
                    data-testid="delivery-failures"
                  >
                    {failures.map((d) => (
                      <li key={d.channel}>
                        {t('deliveryFailed', { channel: t(`channel_${d.channel}`) })}{' '}
                        {d.lastErrorCode ? t(`error_${d.lastErrorCode}`) : null}
                        {d.status === 'fallback_used' ? ` ${t('fallbackUsed')}` : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        paging={paging}
        label={t('pagesLabel')}
        onPage={(to) => {
          void show(unreadOnly, to, rows);
          document.getElementById('centre-title')?.scrollIntoView({ block: 'nearest' });
        }}
        rows={rows}
        onRows={(next, to) => {
          setRows(next);
          void show(unreadOnly, to, next);
        }}
      />
    </section>
  );
}
