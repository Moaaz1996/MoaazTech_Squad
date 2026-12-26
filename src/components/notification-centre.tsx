'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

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
  nextCursor: string | null;
}

const FAILED = new Set(['failed', 'fallback_used']);

/**
 * US-039 notification centre (API-094..096, FR-041): newest first, unread marked, delivery failures shown per
 * channel (RULE-044, RULE-046), mark one or all read, unread filter, older pages. History is kept 90 days.
 */
export function NotificationCentre({ initial, timeZone }: { initial: PageView; timeZone: string }) {
  const path = useAppPath();
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { revision, setUnread, refresh } = useNotificationState();
  const unreadOnlyNow = useRef(unreadOnly);
  useEffect(() => {
    unreadOnlyNow.current = unreadOnly;
  }, [unreadOnly]);
  const seenRevision = useRef(revision);
  // RULE-057 / US-052: Gregorian calendar, Western digits, the owner's time zone.
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (unread: boolean, after: string | null) => {
      const query = new URLSearchParams({ limit: '20' });
      if (unread) query.set('unread', 'true');
      if (after) query.set('cursor', after);
      const res = await api<PageView>(locale, `/notifications?${query.toString()}`);
      if (!res.ok) {
        setError(res.problem.title);
        return null;
      }
      return res.data;
    },
    [locale],
  );

  // FR-113, NFR-023: a new notification (live event or refresh) adds itself to the list and updates what changed.
  useEffect(() => {
    if (revision === seenRevision.current) return;
    seenRevision.current = revision;
    void (async () => {
      const query = new URLSearchParams({ limit: '20' });
      if (unreadOnlyNow.current) query.set('unread', 'true');
      const res = await api<PageView>(locale, `/notifications?${query.toString()}`);
      if (!res.ok) return; // background refresh: no error is shown
      const latest = new Map(res.data.items.map((n) => [n.id, n]));
      setItems((prev) => {
        const known = new Set(prev.map((n) => n.id));
        const fresh = res.data.items.filter((n) => !known.has(n.id));
        return [...fresh, ...prev.map((n) => latest.get(n.id) ?? n)];
      });
    })();
  }, [revision, locale]);

  async function toggleUnread(next: boolean) {
    setUnreadOnly(next);
    const page = await load(next, null);
    if (page) {
      setItems(page.items);
      setCursor(page.nextCursor);
    }
  }

  async function more() {
    const page = await load(unreadOnly, cursor);
    if (page) {
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    }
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
      {cursor ? (
        <button
          type="button"
          onClick={() => void more()}
          className={`mt-4 ${buttonClasses('secondary', 'sm')}`}
        >
          {t('more')}
        </button>
      ) : null}
    </section>
  );
}
